const express = require("express");
const router = express.Router();
const { protect, adminOnly } = require("../middleware/authMiddleware");
const service = require("../services/dailyReportService");

router.use(protect, adminOnly);

// Look at today's PDF without sending anything.
router.get("/preview", async (req, res) => {
  try {
    const pdf = await service.reportPDF(await service.buildReport());
    res.type("application/pdf").send(pdf);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Send today's report to the admin now (for testing).
router.post("/send", async (req, res) => {
  try {
    const report = await service.sendDailyReport();
    res.json({ message: "Report sent", total: report.totals.total, totalDue: report.totalDue });
  } catch (e) {
    res.status(502).json({ message: e.message });
  }
});

module.exports = router;
