const mongoose = require("mongoose");

const RewardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // Short line shown on the reward card.
    description: { type: String, default: "", trim: true, maxlength: 200 },
    // Full details: specs, brand, size, colour, how it is delivered, etc.
    details: { type: String, default: "", trim: true, maxlength: 3000 },
    // Terms & conditions (validity, eligibility, delivery time…).
    terms: { type: String, default: "", trim: true, maxlength: 2000 },
    // Photo paths on the backend server, e.g. "uploads/rewards/rw_abc.jpg".
    // The first photo is the cover image.
    images: {
      type: [String],
      default: [],
      validate: [(v) => v.length <= 6, "A reward can have at most 6 photos"],
    },
    type: {
      type: String,
      enum: ["cash", "voucher", "gift", "leave", "other"],
      default: "gift",
    },
    pointsCost: { type: Number, required: true, min: 1 },
    // For cash rewards: the rupee amount paid (via salary or directly).
    cashValue: { type: Number, default: 0, min: 0 },
    // null = unlimited stock.
    stock: { type: Number, default: null, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Reward", RewardSchema);
