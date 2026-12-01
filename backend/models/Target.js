const mongoose = require("mongoose");

const MilestoneSchema = new mongoose.Schema({
  label: { type: String, trim: true, default: "" },
  // Share of the target amount; >100 means over-achievement (e.g. 110, 125).
  percent: { type: Number, required: true, min: 1, max: 500 },
  bonusPoints: { type: Number, required: true, min: 0 },
  // Optional deadline: the milestone only counts activity up to this date
  // (used for weekly splits). Without it, the whole target period counts.
  dueDate: { type: Date, default: null },
});

const TargetSchema = new mongoose.Schema(
  {
    staff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    metric: {
      type: String,
      enum: ["order_value", "collection_value"],
      required: true,
    },
    title: { type: String, trim: true, default: "" },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    targetAmount: { type: Number, required: true, min: 1 },
    milestones: { type: [MilestoneSchema], default: [] },
    status: {
      type: String,
      enum: ["active", "closed"],
      default: "active",
    },
    notes: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

TargetSchema.index({ startDate: 1, endDate: 1 });

module.exports = mongoose.model("Target", TargetSchema);
