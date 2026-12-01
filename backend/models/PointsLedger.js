const mongoose = require("mongoose");

// Append-only ledger. A staff member's balance is the sum of their entries.
// Entries are never edited or deleted; corrections are new entries.
const PointsLedgerSchema = new mongoose.Schema(
  {
    staff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    points: { type: Number, required: true },
    type: {
      type: String,
      required: true,
      enum: [
        "order", // monthly approved order value
        "collection", // monthly verified collection value
        "milestone", // target milestone bonus
        "adjustment", // manual admin adjustment
        "redemption", // points spent on a reward (negative)
        "redemption_refund", // rejected/cancelled redemption (positive)
        "expiry", // expired points (negative)
      ],
    },
    // Groups entries that belong to the same derived source so the sync job
    // can compare expected vs. booked points. e.g.
    //   order:<staffId>:2026-12
    //   collection:<staffId>:2026-12
    //   milestone:<targetId>:<milestoneId>
    //   redemption:<redemptionId>
    sourceKey: { type: String, index: true },
    description: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

PointsLedgerSchema.index({ staff: 1, createdAt: -1 });

module.exports = mongoose.model("PointsLedger", PointsLedgerSchema);
