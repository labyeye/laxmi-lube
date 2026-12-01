const mongoose = require("mongoose");

// Single settings document for the whole gamification system.
const GamificationSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "global", unique: true },
    enabled: { type: Boolean, default: true },

    // Only activity on/after this date earns points. Defaults to the day the
    // settings were created so historical orders don't flood the ledger.
    startDate: { type: Date, default: Date.now },

    // Earning rules: points per ₹1,000.
    orderPointsPer1000: { type: Number, default: 1, min: 0 },
    collectionPointsPer1000: { type: Number, default: 2, min: 0 },

    // Collections earn points only once verified (recommended).
    collectionsRequireVerification: { type: Boolean, default: true },

    // Rupee value of one point, used for the liability/budget view.
    pointValueRupees: { type: Number, default: 1, min: 0 },

    // Unspent points expire this many months after the month they were
    // earned. 0 = never expire.
    expiryMonths: { type: Number, default: 12, min: 0 },

    // Staff need at least this balance before they can redeem anything.
    minRedeemPoints: { type: Number, default: 500, min: 0 },

    // Staff excluded from gamification (earn nothing, hidden from leaderboard).
    excludedStaff: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true },
);

GamificationSettingsSchema.statics.get = async function () {
  let doc = await this.findOne({ key: "global" });
  if (!doc) doc = await this.create({ key: "global" });
  return doc;
};

module.exports = mongoose.model(
  "GamificationSettings",
  GamificationSettingsSchema,
);
