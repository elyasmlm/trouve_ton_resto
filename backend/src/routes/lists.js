const express = require('express');
const mongoose = require('mongoose');
const List = require('../models/List');
const { notify } = require('../services/notifications');
const Resto = require('../models/Resto');
const User = require('../models/User');
const { requireAuth, httpError } = require('../middleware/auth');
const { ensureDefaultLists } = require('../services/lists');
const { uploadFiles } = require('../middleware/upload');
const Photo = require('../models/Photo');
const { saveCropped } = require('../services/images');
const { dropFiles } = require('../services/profile');
const { isPremium } = require('../utils/style');
const { createLimiter } = require('../middleware/rateLimit');
const { recordEvent } = require('../services/stats');

const router = express.Router();

const MAX_CUSTOM_LISTS = 50;
const MAX_RESTOS = 500;
const MAX_COLLABORATORS = 10;
const ORDER = { wishlist: 0, eatenlist: 1, custom: 2 };

const populateList = (query) => query.populate('user', 'username role').populate('collaborators', 'username');
const sameId = (a, b) => String(a) === String(b);

function serialize(list, userId) {
  const l = typeof list.toObject === 'function' ? list.toObject() : list;
  return {
    _id: l._id,
    name: l.name,
    type: l.type,
    is_public: l.is_public,
    count: l.restos.length,
    restos: l.restos.map((r) => String(r._id || r)),
    owner: { _id: l.user._id, username: l.user.username },
    collaborators: l.collaborators.map((c) => ({ _id: c._id, username: c.username })),
    is_owner: Boolean(userId) && sameId(l.user._id, userId),
    // couverture choisie, tant que la personne est premium
    ...(isPremium(l.user) && (l.cover?.url || l.cover?.preset) && { cover: l.cover.url ? { url: l.cover.url } : { preset: l.cover.preset } }),
    created_at: l.created_at,
    updated_at: l.updated_at,
  };
}

// Les fiches refusées restent enregistrées (elles reviennent si la fiche est rétablie), mais ne sont ni comptées ni montrées
async function present(lists, userId) {
  const hidden = new Set((await Resto.distinct('_id', { _id: { $in: lists.flatMap((l) => l.restos) }, status: 'rejected' })).map(String));
  return lists.map((l) => {
    const list = serialize(l, userId);
    const restos = list.restos.filter((id) => !hidden.has(id));
    return { ...list, restos, count: restos.length };
  });
}
const reload = async (id, userId) => (await present([await populateList(List.findById(id))], userId))[0];

// Charge la liste et calcule les droits. Une liste privée inaccessible répond 404 (on ne révèle pas son existence).
async function loadList(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'List not found');
    const list = await populateList(List.findById(req.params.id));
    if (!list) throw httpError(404, 'List not found');
    const uid = req.user && req.user._id;
    req.list = list;
    req.isOwner = Boolean(uid) && sameId(list.user._id, uid);
    req.canWrite = req.isOwner || (Boolean(uid) && list.collaborators.some((c) => sameId(c._id, uid)));
    if (!req.canWrite && !list.is_public) throw httpError(404, 'List not found');
    next();
  } catch (err) {
    next(err);
  }
}

const requireWrite = (req, res, next) => (req.canWrite ? next() : next(httpError(req.user ? 403 : 401, 'Forbidden')));
const requireOwner = (req, res, next) => (req.isOwner ? next() : next(httpError(req.user ? 403 : 401, 'Only the owner can do this')));
const requireCustom = (req, res, next) => (req.list.type === 'custom' ? next() : next(httpError(400, 'This is a default list')));

// Mes listes (et celles où je collabore). Les listes par défaut sont créées au besoin.
router.get('/', requireAuth, async (req, res, next) => {
  try {
    await ensureDefaultLists(req.user._id);
    const lists = await populateList(List.find({ $or: [{ user: req.user._id }, { collaborators: req.user._id }] }));
    const items = (await present(lists, req.user._id))
      .sort((a, b) => ORDER[a.type] - ORDER[b.type] || new Date(b.updated_at) - new Date(a.updated_at));
    // couverture automatique : une photo de chacun des premiers restos de la liste
    const firsts = items.map((l) => l.restos.slice(0, 6));
    const photos = await Photo.aggregate([{ $match: { resto: { $in: firsts.flat().map((id) => new mongoose.Types.ObjectId(id)) } } }, { $sort: { created_at: -1 } }, { $group: { _id: '$resto', thumb: { $first: { $ifNull: ['$thumb', '$url'] } } } }]);
    const thumbs = new Map(photos.map((p) => [String(p._id), p.thumb]));
    items.forEach((l, i) => (l.thumbs = firsts[i].map((id) => thumbs.get(id)).filter(Boolean).slice(0, 3)));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 40) throw httpError(400, 'name must be 1 to 40 characters');
    if ((await List.countDocuments({ user: req.user._id, type: 'custom' })) >= MAX_CUSTOM_LISTS) {
      throw httpError(400, `You can have up to ${MAX_CUSTOM_LISTS} custom lists`);
    }
    const list = await List.create({ user: req.user._id, name, type: 'custom', is_public: req.body.is_public === true });
    res.status(201).json({ list: await reload(list._id, req.user._id) });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'You already have a list with this name'));
    next(err);
  }
});

// Détail : accessible au propriétaire, aux collaborateurs et à tous si la liste est publique
router.get('/:id', loadList, async (req, res, next) => {
  try {
    const uid = req.user && req.user._id;
    const docs = await Resto.find({ _id: { $in: req.list.restos }, status: { $ne: 'rejected' } }).select('-siret -added_by -search_norm -__v').lean();
    const byId = new Map(docs.map((r) => [String(r._id), r]));
    const restos = req.list.restos.map((id) => byId.get(String(id))).filter(Boolean);
    const [list] = await present([req.list], uid);
    if (!req.canWrite) list.collaborators = []; // une liste publique ne dit pas avec qui elle est partagée
    res.json({ list, restos, can_write: req.canWrite });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, loadList, requireOwner, async (req, res, next) => {
  try {
    const { name, is_public: isPublic } = req.body || {};
    if (name !== undefined) {
      if (req.list.type !== 'custom') throw httpError(400, 'Default lists cannot be renamed');
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) throw httpError(400, 'name must be 1 to 40 characters');
      req.list.name = name.trim();
    }
    if (isPublic !== undefined) {
      if (typeof isPublic !== 'boolean') throw httpError(400, 'is_public must be a boolean');
      req.list.is_public = isPublic;
    }
    await req.list.save();
    res.json({ list: await reload(req.list._id, req.user._id) });
  } catch (err) {
    if (err.code === 11000) return next(httpError(409, 'You already have a list with this name'));
    next(err);
  }
});

// Couverture (premium) : une image envoyée (multipart, champ « files ») ou un motif { preset } ; { preset: null } revient à l'automatique
router.put('/:id/cover', requireAuth, loadList, requireOwner, uploadFiles, async (req, res, next) => {
  try {
    if (!isPremium(req.user)) throw httpError(403, 'This is for premium members');
    const [file] = req.files || [];
    const old = req.list.toObject().cover;
    if (file) {
      const { url, thumb } = await saveCropped(file.buffer, { width: 900, height: 450 });
      req.list.set('cover', { url, thumb });
    } else {
      req.list.set('cover', req.body?.preset ? { preset: req.body.preset } : undefined);
    }
    await req.list.save();
    await dropFiles([old]);
    res.json({ list: await reload(req.list._id, req.user._id) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, loadList, requireOwner, requireCustom, async (req, res, next) => {
  try {
    await req.list.deleteOne();
    await dropFiles([req.list.toObject().cover]);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Pour les tendances, une même personne compte une fois par jour et par resto, quoi qu'elle ajoute ou retire
const savedToday = createLimiter({ max: 1, windowMs: 24 * 60 * 60 * 1000 });

// Ajouter un resto (sans doublon)
router.post('/:id/restos', requireAuth, loadList, requireWrite, async (req, res, next) => {
  try {
    const id = req.body?.resto;
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'resto must be a valid id');
    if (!(await Resto.exists({ _id: id, status: { $ne: 'rejected' } }))) throw httpError(404, 'Resto not found');
    if (req.list.restos.length >= MAX_RESTOS && !req.list.restos.some((r) => sameId(r, id))) {
      throw httpError(400, `A list can hold up to ${MAX_RESTOS} restos`);
    }
    const { modifiedCount } = await List.updateOne({ _id: req.list._id }, { $addToSet: { restos: id } });
    const own = (req.user.restos || []).some((r) => sameId(r, id));
    if (modifiedCount && !own && !savedToday.take(`${req.user._id} ${id}`)) await recordEvent(id, 'saves');
    res.json({ list: await reload(req.list._id, req.user._id) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/restos/:restoId', requireAuth, loadList, requireWrite, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.restoId)) throw httpError(404, 'Resto not found');
    await List.updateOne({ _id: req.list._id }, { $pull: { restos: req.params.restoId } });
    res.json({ list: await reload(req.list._id, req.user._id) });
  } catch (err) {
    next(err);
  }
});

// Collaborateurs (listes personnalisées uniquement), ajoutés par pseudo
router.post('/:id/collaborators', requireAuth, loadList, requireOwner, requireCustom, async (req, res, next) => {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (!username) throw httpError(400, 'username is required');
    const other = await User.findOne({ username }).select('_id');
    if (!other) throw httpError(404, 'User not found');
    if (sameId(other._id, req.user._id)) throw httpError(400, 'You are already the owner');
    if (req.list.collaborators.length >= MAX_COLLABORATORS && !req.list.collaborators.some((c) => sameId(c._id, other._id))) {
      throw httpError(400, `A list can have up to ${MAX_COLLABORATORS} collaborators`);
    }
    const isNew = !req.list.collaborators.some((c) => sameId(c._id, other._id));
    await List.updateOne({ _id: req.list._id }, { $addToSet: { collaborators: other._id } });
    if (isNew) await notify(other._id, 'list_invite', `${req.user.username} t’a invité à la liste « ${req.list.name} ».`, { list: req.list._id });
    res.json({ list: await reload(req.list._id, req.user._id) });
  } catch (err) {
    next(err);
  }
});

// Le propriétaire retire n'importe qui ; un collaborateur peut se retirer lui-même
router.delete('/:id/collaborators/:userId', requireAuth, loadList, async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) throw httpError(404, 'User not found');
    if (!req.isOwner && !sameId(userId, req.user._id)) throw httpError(403, 'Forbidden');
    await List.updateOne({ _id: req.list._id }, { $pull: { collaborators: userId } });
    if (!req.isOwner) return res.status(204).end();
    res.json({ list: await reload(req.list._id, req.user._id) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;