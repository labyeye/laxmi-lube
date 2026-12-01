const mongoose = require("mongoose");

// Flow: Pending (points held) -> Approved -> Fulfilled
//                             -> Rejected (points refunded)
//       Pending -> Cancelled by staff (points refunded)
const RedemptionSchema = new mongoose.Schema(
  {
    staff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    staffName: { type: String, default: "" },
    reward: { type: mongoose.Schema.Types.ObjectId, ref: "Reward" },
    rewardName: { type: String, required: true },
    rewardType: { type: String, default: "gift" },
    // Cover photo at the time of the request, so history still shows it
    // even if the reward's photos change later.
    rewardImage: { type: String, default: "" },
    pointsCost: { type: Number, required: true },
    cashValue: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Fulfilled", "Rejected", "Cancelled"],
      default: "Pending",
      index: true,
    },
    // Cash rewards: "salary" adds it to the next salary record created for
    // the staff member; "direct" means it is paid outside payroll.
    payoutVia: { type: String, enum: ["salary", "direct", null], default: null },
    salary: { type: mongoose.Schema.Types.ObjectId, ref: "Salary", default: null },
    staffNote: { type: String, default: "" },
    adminNote: { type: String, default: "" },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: { type: Date },
    fulfilledAt: { type: Date },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Redemption", RedemptionSchema);
