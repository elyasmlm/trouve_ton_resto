// Sous une fiche : /api/restos/:id/follow, /posts et /questions
const express = require('express');
const mongoose = require('mongoose');
const Post = require('../models/Post');
const Question = require('../models/Question');
const RestoFollow = require('../models/RestoFollow');
const User = require('../models/User');
const loadResto = require('../middleware/loadResto');
const { requireAuth, requireVerifiedMail, httpError } = require('../middleware/auth');
const { uploadFiles } = require('../middleware/upload');
const { announce, deletePosts, owns, presentPosts, presentQuestions, restoCommunity } = require('../services/community');
const { removeImageFiles, saveImage } = require('../services/images');
const { notify } = require('../services/notifications');
const { dayKey } = require('../services/stats');
const { pageParams, pageResult } = require('../utils/pagination');

const router = express.Router({ mergeParams: true });
const wrap = (handler) => (req, res, next) => handler(req, res, next).catch(next);

const MAX_POSTS_PER_DAY = 2; // les abonnés sont prévenus : mieux vaut peu et bien
const MAX_QUESTIONS_PER_DAY = 5;
const MAX_ANSWERS_PER_DAY = 20;
const MAX_ANSWERS = 20;
const MAX_FAQ = 30;
const today = () => new Date(Date.now() - 24 * 3600 * 1000);

const visible = (req, res, next) => next(req.resto.status === 'rejected' ? httpError(404, 'Resto not found') : undefined);
const requireOwner = (req, res, next) => next(owns(req.user, req.resto._id) ? undefined : httpError(403, 'Only the resto owner can do this'));
router.use(loadResto, visible);

// ---------- suivre ----------
// PUT { notify } : suit le resto ; `notify` pour être aussi prévenu de ses publications
router.put('/follow', requireAuth, wrap(async (req, res) => {
  const wants = req.body?.notify;
  if (wants !== undefined && typeof wants !== 'boolean') throw httpError(400, 'notify must be a boolean');
  const filter = { user: req.user._id, resto: req.resto._id };
  const update = wants === undefined ? { $setOnInsert: { notify: false } } : { $set: { notify: wants } };
  await RestoFollow.updateOne(filter, update, { upsert: true }).catch((err) => {
    if (err.code !== 11000) throw err;
    return RestoFollow.updateOne(filter, update);
  });
  res.json({ community: await restoCommunity(req.resto._id, req.user) });
}));

router.delete('/follow', requireAuth, wrap(async (req, res) => {
  await RestoFollow.deleteOne({ user: req.user._id, resto: req.resto._id });
  res.json({ community: await restoCommunity(req.resto._id, req.user) });
}));

// ---------- publications ----------
function readPost(body, old) {
  const { type, text, day } = body || {};
  const next = { type: type ?? old?.type, text: typeof text === 'string' ? text.trim() : old?.text, day: day === undefined ? old?.day : day || undefined };
  if (!Post.TYPES.includes(next.type)) throw httpError(400, `type must be one of ${Post.TYPES.join(', ')}`);
  if (typeof next.text !== 'string' || next.text.length < 3 || next.text.length > 1000) throw httpError(400, 'text must be 3 to 1000 characters');
  if (!['offer', 'event'].includes(next.type)) next.day = undefined;
  if (next.type === 'event' && !next.day) throw httpError(400, 'an event needs a day');
  if (next.day !== undefined && next.day !== old?.day) {
    const real = typeof next.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(next.day) && new Date(`${next.day}T00:00:00Z`).toJSON()?.startsWith(next.day);
    if (!real || next.day < dayKey(new Date())) throw httpError(400, 'day must be today or later');
  }
  return next;
}

router.get('/posts', wrap(async (req, res) => {
  const p = pageParams(req.query);
  const filter = { resto: req.resto._id };
  const [items, total] = await Promise.all([Post.find(filter).sort({ created_at: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(), Post.countDocuments(filter)]);
  const reach = owns(req.user, req.resto._id) ? await RestoFollow.countDocuments({ resto: req.resto._id, notify: true }) : undefined; // combien d'abonnés seront prévenus
  res.json({ ...pageResult(await presentPosts(items, req.user), total, p), ...(reach !== undefined && { reach }) });
}));

// Multipart : type, text, day, et une photo facultative (champ « files »)
router.post('/posts', requireAuth, requireVerifiedMail, requireOwner, uploadFiles, wrap(async (req, res) => {
  const content = readPost(req.body);
  if ((await Post.countDocuments({ resto: req.resto._id, created_at: { $gte: today() } })) >= MAX_POSTS_PER_DAY) throw httpError(429, `You can publish up to ${MAX_POSTS_PER_DAY} posts per day`);
  const [file] = req.files || [];
  const image = file && (await saveImage(file.buffer));
  let post;
  try {
    post = await Post.create({ ...content, resto: req.resto._id, user: req.user._id, ...(image && { photo: { url: image.url, thumb: image.thumb } }) });
  } catch (err) {
    if (image) await removeImageFiles(image).catch(() => {});
    throw err;
  }
  await announce(post, req.resto);
  res.status(201).json({ post: (await presentPosts([post.toObject()], req.user))[0] });
}));

async function loadPost(req) {
  const post = mongoose.isValidObjectId(req.params.postId) && (await Post.findOne({ _id: req.params.postId, resto: req.resto._id }));
  if (!post) throw httpError(404, 'Post not found');
  return post;
}

// Corriger une publication ne prévient pas les abonnés une deuxième fois
router.patch('/posts/:postId', requireAuth, requireOwner, wrap(async (req, res) => {
  const post = await loadPost(req);
  post.set(readPost(req.body, post));
  await post.save();
  res.json({ post: (await presentPosts([post.toObject()], req.user))[0] });
}));

router.delete('/posts/:postId', requireAuth, wrap(async (req, res) => {
  const post = await loadPost(req);
  if (!owns(req.user, req.resto._id) && req.user.role !== 'admin') throw httpError(403, 'Forbidden');
  await deletePosts({ _id: post._id });
  res.status(204).end();
}));

const setLike = (liked) => wrap(async (req, res) => {
  const { _id } = await loadPost(req);
  const id = req.user._id;
  // le compteur ne bouge que si le vote change vraiment, même avec deux clics en même temps
  if (liked) await Post.updateOne({ _id, liked_by: { $ne: id } }, { $addToSet: { liked_by: id }, $inc: { likes: 1 } });
  else await Post.updateOne({ _id, liked_by: id }, { $pull: { liked_by: id }, $inc: { likes: -1 } });
  res.json({ likes: (await Post.findById(_id).select('likes').lean())?.likes ?? 0, liked });
});
router.put('/posts/:postId/like', requireAuth, setLike(true));
router.delete('/posts/:postId/like', requireAuth, setLike(false));

// ---------- questions ----------
const readText = (value, min, max, name) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min || text.length > max) throw httpError(400, `${name} must be ${min} to ${max} characters`);
  return text;
};
const present = async (question, user) => (await presentQuestions([question.toObject()], user))[0];

// Les questions du restaurateur d'abord, puis les plus récentes
router.get('/questions', wrap(async (req, res) => {
  const p = pageParams(req.query);
  const filter = { resto: req.resto._id };
  const [items, total] = await Promise.all([Question.find(filter).sort({ by_resto: -1, created_at: -1, _id: -1 }).skip(p.skip).limit(p.limit).lean(), Question.countDocuments(filter)]);
  res.json(pageResult(await presentQuestions(items, req.user), total, p));
}));

// POST { text } : question d'un membre. Le restaurateur envoie { text, answer } pour remplir sa FAQ lui-même.
router.post('/questions', requireAuth, requireVerifiedMail, wrap(async (req, res) => {
  const text = readText(req.body?.text, 5, 200, 'question');
  const mine = owns(req.user, req.resto._id);
  if (mine) {
    const answer = readText(req.body?.answer, 2, 600, 'answer');
    if ((await Question.countDocuments({ resto: req.resto._id, by_resto: true })) >= MAX_FAQ) throw httpError(429, `You can add up to ${MAX_FAQ} questions yourself`);
    const question = await Question.create({ resto: req.resto._id, user: req.user._id, text, by_resto: true, answers: [{ user: req.user._id, text: answer, official: true }] });
    return res.status(201).json({ question: await present(question, req.user) });
  }
  if ((await Question.countDocuments({ user: req.user._id, created_at: { $gte: today() } })) >= MAX_QUESTIONS_PER_DAY) throw httpError(429, `You can ask up to ${MAX_QUESTIONS_PER_DAY} questions per day`);
  const question = await Question.create({ resto: req.resto._id, user: req.user._id, text });
  await notify(await User.distinct('_id', { restos: req.resto._id }), 'question_new', `Question sur « ${req.resto.name} » : ${text}`, { resto: req.resto._id, question: question._id, by: req.user._id });
  return res.status(201).json({ question: await present(question, req.user) });
}));

async function loadQuestion(req) {
  const question = mongoose.isValidObjectId(req.params.questionId) && (await Question.findOne({ _id: req.params.questionId, resto: req.resto._id }));
  if (!question) throw httpError(404, 'Question not found');
  return question;
}

// PUT { text } : ma réponse (une par personne, modifiable). Celle du restaurateur est marquée comme telle.
router.put('/questions/:questionId/answer', requireAuth, requireVerifiedMail, wrap(async (req, res) => {
  const text = readText(req.body?.text, 2, 600, 'answer');
  const question = await loadQuestion(req);
  const official = owns(req.user, req.resto._id);
  if (question.by_resto && !official) throw httpError(403, 'Only the resto owner can do this');
  const old = question.answers.find((a) => a.user.equals(req.user._id));
  if (old) {
    old.set({ text, official });
    await question.save();
  } else {
    const [{ n = 0 } = {}] = await Question.aggregate([{ $match: { 'answers.user': req.user._id } }, { $unwind: '$answers' }, { $match: { 'answers.user': req.user._id, 'answers.date': { $gte: today() } } }, { $count: 'n' }]);
    if (n >= MAX_ANSWERS_PER_DAY) throw httpError(429, `You can write up to ${MAX_ANSWERS_PER_DAY} answers per day`);
    // la condition est vérifiée au moment d'écrire : pas de doublon ni de dépassement si deux réponses arrivent ensemble
    const full = official ? {} : { [`answers.${MAX_ANSWERS - 1}`]: { $exists: false } };
    const { modifiedCount } = await Question.updateOne({ _id: question._id, 'answers.user': { $ne: req.user._id }, ...full }, { $push: { answers: { user: req.user._id, text, official } } });
    if (!modifiedCount) throw httpError(409, 'This question already has enough answers');
    if (!question.user.equals(req.user._id)) await notify(question.user, 'question_answered', `${official ? `« ${req.resto.name} »` : req.user.username} a répondu à ta question : ${text}`, { resto: req.resto._id, question: question._id, by: req.user._id });
  }
  res.json({ question: await present(await Question.findById(question._id), req.user) });
}));

router.delete('/questions/:questionId/answer', requireAuth, wrap(async (req, res) => {
  const question = await loadQuestion(req);
  if (question.by_resto) throw httpError(409, 'Delete the question instead');
  await Question.updateOne({ _id: question._id }, { $pull: { answers: { user: req.user._id } } });
  res.json({ question: await present(await Question.findById(question._id), req.user) });
}));

// L'auteur retire sa question ; le restaurateur ne peut pas effacer celle d'un membre, seulement la signaler
router.delete('/questions/:questionId', requireAuth, wrap(async (req, res) => {
  const question = await loadQuestion(req);
  const allowed = question.by_resto ? owns(req.user, req.resto._id) : question.user.equals(req.user._id);
  if (!allowed && req.user.role !== 'admin') throw httpError(403, 'Forbidden');
  await question.deleteOne();
  res.status(204).end();
}));

module.exports = router;
