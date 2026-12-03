const mongoose = require("mongoose");

// One row per day, so the report goes out once even across restarts.
const schema = new mongoose.Schema(
  {
    day: { type: String, required: true, unique: true }, // YYYY-MM-DD, India time
    attempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null }, // set while a send is running
    sentAt: { type: Date, default: null },
    lastError: { type: String, default: "" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("DailyReportLog", schema);
