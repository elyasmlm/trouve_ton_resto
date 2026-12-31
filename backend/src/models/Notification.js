const mongoose = require('mongoose');

const TYPES = ['list_invite', 'resto_verified', 'resto_rejected', 'content_removed', 'new_review', 'review_reply', 'claim_request', 'claim_approved', 'claim_rejected', 'dispute_report', 'dispute_opened', 'dispute_verification', 'dispute_verified', 'dispute_resolved', 'new_badge', 'new_follower', 'campaign_request', 'campaign_active', 'campaign_rejected', 'campaign_done', 'resto_post', 'question_new', 'question_answered', 'group_added', 'group_message', 'outing_started', 'outing_decided', 'suggestion_new', 'suggestion_info', 'suggestion_review', 'suggestion_accepted', 'suggestion_rejected'];

// Notification affichée dans la cloche d'un utilisateur ; créée par services/notifications.js
const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    message: { type: String, required: true, maxlength: 300 },
    read: { type: Boolean, default: false },
    data: { type: mongoose.Schema.Types.Mixed }, // ex. { resto: ObjectId, list: ObjectId }
  },
  { collection: 'notifications', timestamps: { createdAt: 'created_at', updatedAt: false } }
);
notificationSchema.index({ user: 1, read: 1, created_at: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.TYPES = TYPES;
