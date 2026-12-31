// Droits RGPD : remettre à une personne ses données, et les effacer
const Challenge = require('../models/Challenge');
const Claim = require('../models/Claim');
const Dispute = require('../models/Dispute');
const List = require('../models/List');
const MailCode = require('../models/MailCode');
const Notification = require('../models/Notification');
const PasswordReset = require('../models/PasswordReset');
const Photo = require('../models/Photo');
const Report = require('../models/Report');
const Resto = require('../models/Resto');
const Review = require('../models/Review');
const Suggestion = require('../models/Suggestion');
const Follow = require('../models/Follow');
const Signal = require('../models/Signal');
const Post = require('../models/Post');
const AdView = require('../models/AdView');
const Campaign = require('../models/Campaign');
const Question = require('../models/Question');
const RestoFollow = require('../models/RestoFollow');
const Visit = require('../models/Visit');
const Group = require('../models/Group');
const Message = require('../models/Message');
const User = require('../models/User');
const { removeImageFiles } = require('./images');
const { dropFiles, profileImages } = require('./profile');
const { leaveAllGroups } = require('./groups');
const { deleteUserCommunity } = require('./community');
const { recomputeInsideRating } = require('./ratings');

async function exportData(user) {
  const id = user._id;
  const [reviews, replies, photos, lists, claims, disputes, reports, notifications, restos, corrections, journal, following, groups, messages, signals, posts, questions, answered, restosFollowed, campaigns, adViews] = await Promise.all([
    Review.find({ user: id }).select('-__v -reply.user').lean(),
    Review.find({ 'reply.user': id }).select('resto reply.text reply.date').lean(),
    Photo.find({ user: id }).select('-__v').lean(),
    List.find({ user: id }).select('name type restos is_public created_at').lean(),
    Claim.find({ user: id }).select('resto siret company_name status created_at').lean(),
    Dispute.find({ challenger: id }).select('resto siret company_name message status created_at').lean(),
    Report.find({ reporter: id }).select('type target reason details status created_at').lean(),
    Notification.find({ user: id }).select('message read created_at').lean(),
    Resto.find({ added_by: id }).select('name location created_at').lean(),
    Suggestion.find({ user: id }).select('resto changes note status created_at').lean(),
    Visit.find({ user: id }).select('-user -__v').lean(),
    Follow.find({ follower: id }).populate('member', 'username').lean(),
    Group.find({ 'members.user': id }).select('name').lean(),
    Message.find({ user: id }).select('group text created_at').lean(),
    Signal.find({ user: id }).select('-_id -user').lean(),
    Post.find({ user: id }).select('resto type text day photo created_at').lean(),
    Question.find({ user: id }).select('resto text created_at').lean(),
    Question.find({ 'answers.user': id }).select('resto text answers').lean(),
    RestoFollow.find({ user: id }).select('-_id resto notify created_at').lean(),
    Campaign.find({ user: id }).select('-_id -user').lean(),
    AdView.find({ user: id }).select('-_id resto opened at').lean(),
  ]);
  return { exported_at: new Date(), account: user.toJSON(), reviews, replies, photos, lists, claims, disputes, reports, notifications, restos_added: restos, corrections, journal, following: following.map((f) => f.member?.username).filter(Boolean), groups, messages, feed_learning: signals, posts, questions, answers: answered.flatMap((q) => q.answers.filter((a) => a.user.equals(id)).map((a) => ({ question: q.text, resto: q.resto, text: a.text, date: a.date }))), restos_followed: restosFollowed, campaigns, sponsored_seen: adViews };
}

// Efface le compte et ce que la personne a publié. Les fiches de restos qu'elle a ajoutées restent, sans son nom.
// Le compte est supprimé en dernier : si une étape échoue, la personne peut recommencer.
async function deleteAccount(user) {
  const id = user._id;
  const [reviews, photos, ownLists, claims, disputes] = await Promise.all([
    Review.find({ user: id }).select('resto').lean(),
    Photo.find({ user: id }).lean(),
    List.find({ user: id }).select('cover').lean(),
    Claim.find({ user: id }).distinct('_id'),
    Dispute.find({ challenger: id }).distinct('_id'),
  ]);
  const lists = ownLists.map((l) => l._id);
  await dropFiles([...profileImages(user.toObject()), ...ownLists.map((l) => l.cover)]);
  await Promise.all([leaveAllGroups(id), deleteUserCommunity(id)]);
  const reviewIds = reviews.map((r) => r._id);

  await Promise.all(photos.map((p) => removeImageFiles(p).catch((err) => console.warn('Photo file not removed:', err.message))));
  await Promise.all([
    Review.deleteMany({ user: id }),
    Review.updateMany({ 'reply.user': id }, { $unset: { reply: '' } }),
    Review.updateMany({ helpful_by: id }, { $pull: { helpful_by: id }, $inc: { helpful: -1 } }),
    Photo.deleteMany({ user: id }),
    List.deleteMany({ user: id }),
    List.updateMany({ collaborators: id }, { $pull: { collaborators: id } }),
    Claim.deleteMany({ user: id }),
    Dispute.deleteMany({ challenger: id }),
    Dispute.updateMany({ against: id }, { $pull: { against: id } }),
    Challenge.deleteMany({ $or: [{ ref: { $in: [...claims, ...disputes] } }, { created_by: id }] }),
    Report.deleteMany({ $or: [{ reporter: id }, { target: { $in: [...reviewIds, ...photos.map((p) => p._id)] } }] }),
    Suggestion.deleteMany({ user: id }),
    Visit.deleteMany({ user: id }),
    Signal.deleteMany({ user: id }),
    AdView.deleteMany({ user: id }),
    Campaign.deleteMany({ user: id }),
    Follow.deleteMany({ $or: [{ follower: id }, { member: id }] }),
    Report.deleteMany({ type: 'user', target: id }),
    PasswordReset.deleteMany({ user: id }),
    MailCode.deleteMany({ user: id }),
    Resto.updateMany({ added_by: id }, { $unset: { added_by: '' } }),
    // ses notifications, et celles d'autres comptes qui la citent (avis, invitation, demande, litige)
    Notification.deleteMany({
      $or: [{ user: id }, { 'data.review': { $in: reviewIds } }, { 'data.list': { $in: lists } }, { 'data.claim': { $in: claims } }, { 'data.dispute': { $in: disputes } }, { 'data.follower': id }, { 'data.by': id }],
    }),
  ]);
  for (const resto of new Set(reviews.map((r) => String(r.resto)))) {
    await recomputeInsideRating(reviews.find((r) => String(r.resto) === resto).resto);
  }
  await User.deleteOne({ _id: id });
}

module.exports = { exportData, deleteAccount };
