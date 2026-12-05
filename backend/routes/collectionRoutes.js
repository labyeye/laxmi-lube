const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");

// Parse collectedOn: if date-only string, use actual current time (for today) or midnight IST (for past dates)
function parseCollectedOn(dateStr) {
  if (!dateStr) return new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const todayIST = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    });
    if (dateStr === todayIST) return new Date(); // actual current time for today
    return new Date(dateStr + "T00:00:00+05:30"); // midnight IST for past dates
  }
  return new Date(dateStr);
}
const Collection = require("../models/Collection");
const Bill = require("../models/Bill");
const Retailer = require("../models/Retailer");
const {
  protect,
  adminOnly,
  checkPermission,
} = require("../middleware/authMiddleware");
const { format } = require("date-fns");
const exceljs = require("exceljs");
const { parseSheet, matchRow, buildIndex, referredEntries } = require("../services/voucherMatchService");
const {
  generateReceiptPDF,
  generateGroupReceiptPDF,
} = require("../services/pdfService");
const {
  sendRetailerReceipt,
  sendAdminNotification,
} = require("../services/whatsappService");

const screenshotStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = "uploads/screenshots";
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `ss_${Date.now()}${ext}`);
  },
});
const uploadScreenshot = multer({
  storage: screenshotStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files allowed"));
  },
});

// ── Shared WhatsApp trigger (used by auto-send and manual endpoint) ───────────
const PAYMENT_MODE_LABELS = {
  Cash: "Cash",
  cheque: "Cheque",
  bank_transfer: "Bank Transfer",
  upi: "UPI",
};

// Sends only the retailer's PDF receipt for one collection; does NOT notify admin.
async function sendRetailerReceiptOnly(collectionId) {
  const collection = await Collection.findById(collectionId)
    .populate({
      path: "bill",
      select: "billNumber retailer amount dueAmount billDate brand company",
      populate: { path: "company", select: "name" },
    })
    .populate("collectedBy", "name");

  if (!collection) throw new Error("Collection not found");

  const bill = collection.bill;
  const retailer = await Retailer.findOne({ name: bill?.retailer });
  const staffName = collection.collectedBy?.name || "Staff";
  const billNumber = bill?.billNumber || "N/A";
  const collectionDate = format(
    new Date(collection.collectedOn),
    "dd MMM yyyy",
  );
  const amountFormatted = parseFloat(collection.amountCollected).toFixed(2);
  const paymentModeLabel =
    PAYMENT_MODE_LABELS[collection.paymentMode] || collection.paymentMode;

  const pdfBuffer = await generateReceiptPDF(
    collection,
    bill,
    retailer,
    collection.collectedBy,
    process.env.COMPANY_NAME || "Distribution Co.",
  );
  const pdfFilename = `receipt_${billNumber}_${Date.now()}.pdf`;

  let waStatus = "no_phone";

  if (retailer?.phone) {
    await sendRetailerReceipt(
      retailer.phone,
      pdfBuffer,
      pdfFilename,
      {
        retailerName: retailer.name,
        amount: amountFormatted,
        billNumber,
        date: collectionDate,
        staffName,
      },
      collectionId.toString(),
    );
    waStatus = "sent";
  }

  await Collection.findByIdAndUpdate(collectionId, {
    whatsappStatus: waStatus,
    whatsappSentAt: waStatus === "sent" ? new Date() : undefined,
  });

  return {
    waStatus,
    retailer,
    bill,
    staffName,
    billNumber,
    collectionDate,
    amountFormatted,
    paymentModeLabel,
  };
}

// Sends exactly one admin WhatsApp notification, regardless of how many bills were paid.
async function sendAdminNotifyOnce({
  retailerName,
  retailerPhone,
  retailerAddress,
  amount,
  billNumber,
  paymentMode,
  staffName,
  date,
}) {
  const adminPhone = process.env.ADMIN_WHATSAPP_PHONE;
  if (!adminPhone) return;
  await sendAdminNotification(adminPhone, {
    retailerName,
    retailerPhone,
    retailerAddress,
    amount,
    billNumber,
    paymentMode,
    staffName,
    date,
  });
}

async function triggerWhatsApp(collectionId) {
  const r = await sendRetailerReceiptOnly(collectionId);

  await sendAdminNotifyOnce({
    retailerName: r.bill?.retailer || "N/A",
    retailerPhone: r.retailer?.phone || "N/A",
    retailerAddress:
      [r.retailer?.address1, r.retailer?.address2].filter(Boolean).join(", ") ||
      "N/A",
    amount: r.amountFormatted,
    billNumber: r.billNumber,
    paymentMode: r.paymentModeLabel,
    staffName: r.staffName,
    date: r.collectionDate,
  });

  return {
    whatsappStatus: r.waStatus,
    retailerPhone: r.retailer?.phone || null,
  };
}

// Sends ONE combined receipt to the retailer for all bills in a split-payment
// group, and ONE admin notification — never N messages per bill.
async function triggerGroupWhatsApp(paymentGroupId) {
  const members = await Collection.find({ paymentGroupId })
    .populate({
      path: "bill",
      select: "billNumber retailer amount dueAmount billDate brand company",
      populate: { path: "company", select: "name" },
    })
    .populate("collectedBy", "name");

  if (members.length === 0) throw new Error("Payment group not found");

  const first = members[0];
  const retailer = await Retailer.findOne({ name: first.bill?.retailer });
  const staffName = first.collectedBy?.name || "Staff";
  const collectionDate = format(new Date(first.collectedOn), "dd MMM yyyy");
  const totalAmount = members
    .reduce((sum, c) => sum + c.amountCollected, 0)
    .toFixed(2);
  const paymentModeLabel =
    PAYMENT_MODE_LABELS[first.paymentMode] || first.paymentMode;

  // Combined bill string for template body: "#1042 (₹5000), #1043 (₹3000)"
  const combinedBillStr = members
    .map((m) => `#${m.bill?.billNumber} (₹${Math.round(m.amountCollected)})`)
    .join(", ");

  // Also keep a plain bill number list for the admin notification
  const combinedBillNumbers = members.map((m) => m.bill?.billNumber).join(", ");

  let waStatus = "no_phone";

  if (retailer?.phone) {
    try {
      // Generate ONE combined PDF for all bills in the group
      const pdfBuffer = await generateGroupReceiptPDF(members, retailer);
      const pdfFilename = `receipt_group_${paymentGroupId}_${Date.now()}.pdf`;

      await sendRetailerReceipt(
        retailer.phone,
        pdfBuffer,
        pdfFilename,
        {
          retailerName: retailer.name,
          amount: totalAmount,
          billNumber: combinedBillStr,
          date: collectionDate,
          staffName,
        },
        // Button payload references the group so the webhook can mark all members
        `GROUP:${paymentGroupId}`,
      );
      waStatus = "sent";
    } catch (err) {
      console.error("Group retailer receipt send failed:", err.message);
    }
  }

  // Update whatsappStatus on every member in the group
  await Collection.updateMany(
    { paymentGroupId },
    {
      whatsappStatus: waStatus,
      ...(waStatus === "sent" ? { whatsappSentAt: new Date() } : {}),
    },
  );

  await sendAdminNotifyOnce({
    retailerName: first.bill?.retailer || "N/A",
    retailerPhone: retailer?.phone || "N/A",
    retailerAddress:
      [retailer?.address1, retailer?.address2].filter(Boolean).join(", ") ||
      "N/A",
    amount: totalAmount,
    billNumber: combinedBillNumbers,
    paymentMode: paymentModeLabel,
    staffName,
    date: collectionDate,
  });

  return { whatsappStatus: waStatus, retailerPhone: retailer?.phone || null };
}

// ── Helper function to filter payment details by payment mode ─────────────────
const getFilteredPaymentDetails = (paymentMode, paymentDetails) => {
  if (!paymentDetails) {
    return paymentMode === "Cash" ? { receiptNumber: "Money Received" } : null;
  }

  const modeSpecificDetails = {
    upi: ["upiId", "transactionId"],
    cash: ["receiptNumber"],
    cheque: ["chequeNumber", "bankName"],
    bank_transfer: ["transactionId", "bankName"],
  };

  const relevantKeys = modeSpecificDetails[paymentMode] || [];
  const filteredDetails = {};

  relevantKeys.forEach((key) => {
    if (paymentDetails[key] && paymentDetails[key] !== "undefined") {
      filteredDetails[key] = paymentDetails[key];
    }
  });

  // Special handling for cash payments
  if (paymentMode === "Cash" && !filteredDetails.receiptNumber) {
    filteredDetails.receiptNumber = "Money Received";
  }

  return Object.keys(filteredDetails).length > 0 ? filteredDetails : null;
};

// Export today's collections to Excel
router.get("/export/today-collections/excel", protect, async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Get today's collections with populated data
    const collections = await Collection.find({
      collectedOn: {
        $gte: today,
        $lt: tomorrow,
      },
    })
      .populate("bill", "billNumber retailer amount dueAmount billDate brand")
      .populate("collectedBy", "name");

    // Create workbook and worksheet
    const workbook = new exceljs.Workbook();
    const worksheet = workbook.addWorksheet("Today's Collections");

    // Set columns
    worksheet.columns = [
      { header: "Retailer Name", key: "retailer", width: 25 },
      { header: "Bill Number", key: "billNumber", width: 15 },
      { header: "Bill Date", key: "billDate", width: 15 },
      { header: "Collection Amount", key: "collectionAmount", width: 20 },
      { header: "Due Amount", key: "dueAmount", width: 15 },
      { header: "Payment Mode", key: "paymentMode", width: 15 },
      { header: "Payment Date", key: "paymentDate", width: 15 },
      { header: "Collected By", key: "collectedBy", width: 20 },
      { header: "Cheque No", key: "chequeNumber", width: 15 },
      { header: "Bank Name", key: "bankName", width: 20 },
      { header: "UPI ID", key: "upiId", width: 25 },
      { header: "Transaction ID", key: "transactionId", width: 25 },
      { header: "Receipt No", key: "receiptNumber", width: 15 },
    ];

    // Style headers
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF4F81BD" },
      };
      cell.alignment = { vertical: "middle", horizontal: "center" };
    });

    // Add data rows
    collections.forEach((collection) => {
      const paymentDetails = collection.paymentDetails || {};

      worksheet.addRow({
        retailer: collection.bill?.retailer || "N/A",
        billNumber: collection.bill?.billNumber || "N/A",
        billDate: collection.bill?.billDate
          ? format(new Date(collection.bill.billDate), "dd/MM/yyyy")
          : "N/A",
        collectionAmount: collection.amountCollected,
        dueAmount: collection.bill?.dueAmount || 0,
        paymentMode: collection.paymentMode
          ? collection.paymentMode.charAt(0).toUpperCase() +
            collection.paymentMode.slice(1).toLowerCase()
          : "N/A",
        paymentDate: format(new Date(collection.collectedOn), "dd/MM/yyyy"),
        collectedBy: collection.collectedBy?.name || "System",
        chequeNumber: paymentDetails.chequeNumber || "",
        bankName: paymentDetails.bankName || "",
        upiId: paymentDetails.upiId || "",
        transactionId:
          paymentDetails.transactionId || paymentDetails.upiTransactionId || "",
        receiptNumber:
          collection.paymentMode === "Cash"
            ? paymentDetails.receiptNumber || "Money Received"
            : "",
      });
    });

    // Format currency columns
    [4, 5, 8].forEach((colNum) => {
      worksheet.columns[colNum].numFmt = "#,##0.00";
    });

    // Auto-fit columns
    worksheet.columns.forEach((column) => {
      let maxLength = 0;
      column.eachCell({ includeEmpty: true }, (cell) => {
        const columnLength = cell.value ? cell.value.toString().length : 0;
        if (columnLength > maxLength) {
          maxLength = columnLength;
        }
      });
      column.width = Math.min(
        Math.max(maxLength + 2, column.header.length + 2),
        50,
      );
    });

    // Set response headers
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=today_collections_${format(
        new Date(),
        "yyyyMMdd",
      )}.xlsx`,
    );

    // Send the workbook
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error("Excel export error:", err);
    res.status(500).json({
      message: "Failed to export today's collections",
      error: err.message,
    });
  }
});

// ── Audit report: who entered / verified, when, how, with proof photo ─────────
router.get("/export/audit/excel", protect, adminOnly, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const filter = {};
    if (startDate || endDate) {
      filter.collectedOn = {};
      if (startDate) filter.collectedOn.$gte = new Date(`${startDate}T00:00:00+05:30`);
      if (endDate) filter.collectedOn.$lte = new Date(`${endDate}T23:59:59.999+05:30`);
    }
    const collections = await Collection.find(filter)
      .populate("bill", "billNumber retailer")
      .populate("collectedBy", "name")
      .populate("verifiedBy", "name")
      .sort({ collectedOn: -1 })
      .lean();

    const workbook = new exceljs.Workbook();
    const sheet = workbook.addWorksheet("Audit Report", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    sheet.columns = [
      ["Voucher No", "voucherNo", 18],
      ["Bill No", "billNumber", 14],
      ["Retailer", "retailer", 28],
      ["Amount", "amount", 12],
      ["Payment Mode", "mode", 15],
      ["Collection Date", "collectedOn", 15],
      ["Entry By", "enteredBy", 18],
      ["Entry On", "enteredOn", 22],
      ["Entry Method", "entryMethod", 14],
      ["Status", "status", 13],
      ["Verified / Checked By", "verifiedBy", 22],
      ["Verified / Checked On", "verifiedOn", 22],
      ["Verification Method", "verifyMethod", 20],
      ["Remarks", "remarks", 30],
      ["Proof Photo", "proof", 22],
    ].map(([header, key, width]) => ({ header, key, width }));
    sheet.getRow(1).font = { bold: true };

    const ist = (d, withTime = true) =>
      d
        ? new Date(d).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            ...(withTime && { timeStyle: "short" }),
          })
        : "";

    // ponytail: photos are embedded full size up to this total, the rest are links only.
    // Add server-side thumbnails if reports get too heavy.
    let photoBudget = 100 * 1024 * 1024;

    for (const c of collections) {
      const checked = c.verificationStatus !== "pending";
      const byExcel = c.voucherNo && c.verificationRemarks === `Excel voucher ${c.voucherNo}`;
      const row = sheet.addRow({
        voucherNo: c.voucherNo || "",
        billNumber: c.bill?.billNumber || "",
        retailer: c.bill?.retailer || "",
        amount: c.amountCollected,
        mode: c.paymentMode,
        collectedOn: ist(c.collectedOn, false),
        enteredBy: c.collectedBy?.name || "",
        enteredOn: ist(c.createdAt),
        entryMethod: "Manual",
        status: { verified: "Verified", not_verified: "Not Verified" }[c.verificationStatus] || "Pending",
        verifiedBy: c.verifiedBy?.name || "",
        verifiedOn: ist(c.verifiedAt),
        verifyMethod: checked ? (byExcel ? "Excel Import" : "Manual") : "",
        remarks: [c.remarks, c.verificationRemarks].filter(Boolean).join(" | "),
        proof: "No photo",
      });
      row.alignment = { vertical: "middle", wrapText: true };

      if (!c.screenshotPath) continue;
      const file = c.screenshotPath.replace(/\\/g, "/");
      const cell = row.getCell("proof");
      cell.value = {
        text: "Open photo",
        hyperlink: `https://backend.laxmilube.in/${file}`,
      };
      cell.alignment = { vertical: "bottom" };

      // Excel can only embed jpeg / png / gif; anything else stays a link
      const ext = path.extname(file).slice(1).toLowerCase().replace("jpg", "jpeg");
      if (!["jpeg", "png", "gif"].includes(ext) || !fs.existsSync(file)) continue;
      const { size } = fs.statSync(file);
      if (size > photoBudget) continue;
      photoBudget -= size;

      row.height = 110; // points
      const col = sheet.getColumn("proof").number - 1; // image anchors are 0-based
      sheet.addImage(workbook.addImage({ filename: file, extension: ext }), {
        tl: { col: col + 0.05, row: row.number - 1 + 0.03 },
        br: { col: col + 0.95, row: row.number - 1 + 0.83 },
        editAs: "oneCell",
      });
    }

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", "attachment; filename=audit_report.xlsx");
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error("Audit export error:", err);
    res.status(500).json({ message: "Failed to export audit report", error: err.message });
  }
});

// Get next auto-generated receipt number (0001, 0002, ...)
// Kalahanu bills get their own sequence, starting fresh at 0001; every other
// company keeps the original combined sequence.
router.get("/next-receipt-number", protect, async (req, res) => {
  try {
    const { company } = req.query;
    if (company) {
      const Company = require("../models/Company");
      const comp = await Company.findById(company).select("name").lean();
      if (comp && /kalahanu/i.test(comp.name)) {
        const billIds = await Bill.find({ company }).distinct("_id");
        const count = await Collection.countDocuments({
          paymentMode: "Cash",
          bill: { $in: billIds },
        });
        return res.json({ receiptNumber: String(count + 1).padStart(4, "0") });
      }
    }
    const count = await Collection.countDocuments({ paymentMode: "Cash" });
    const nextNumber = String(count + 1).padStart(4, "0");
    res.json({ receiptNumber: nextNumber });
  } catch (err) {
    res.status(500).json({
      message: "Failed to generate receipt number",
      error: err.message,
    });
  }
});

// Create a new collection
router.post(
  "/",
  protect,
  uploadScreenshot.single("screenshot"),
  async (req, res) => {
    try {
      const {
        bill,
        amountCollected,
        paymentMode,
        remarks,
        paymentDetails,
        collectedOn,
      } = req.body;

      const parsedPaymentDetails =
        typeof paymentDetails === "string"
          ? JSON.parse(paymentDetails)
          : paymentDetails;

      // Validate required fields
      if (!bill || !amountCollected || !paymentMode || !collectedOn) {
        return res.status(400).json({
          message:
            "Bill ID, amount collected, payment mode and collection date are required",
        });
      }

      // Validate amount
      const amount = parseFloat(amountCollected);
      if (isNaN(amount) || amount <= 0 || amount > 1000000) {
        return res.status(400).json({
          message: "Amount must be a positive number less than 1,000,000",
        });
      }

      // Validate decimal places
      if (!/^\d+(\.\d{1,2})?$/.test(amountCollected)) {
        return res.status(400).json({
          message: "Amount must have up to 2 decimal places",
        });
      }

      // Check if bill exists
      const existingBill = await Bill.findById(bill);
      if (!existingBill) {
        return res.status(404).json({ message: "Bill not found" });
      }

      // Validate amount against due amount
      if (amount > existingBill.dueAmount) {
        return res.status(400).json({
          message: `Amount cannot exceed due amount of ${existingBill.dueAmount.toFixed(2)}`,
        });
      }

      // Validate payment details based on payment mode
      let validationError;
      switch (paymentMode) {
        case "upi":
          if (!parsedPaymentDetails?.upiId) {
            validationError = "UPI ID is required for UPI payments";
          }
          break;
        case "cheque":
          if (
            !parsedPaymentDetails?.chequeNumber ||
            !parsedPaymentDetails?.bankName
          ) {
            validationError =
              "Cheque number and bank name are required for cheque payments";
          }
          break;
        case "bank_transfer":
          if (
            !parsedPaymentDetails?.transactionId ||
            !parsedPaymentDetails?.bankName
          ) {
            validationError =
              "Transaction ID and bank name are required for bank transfers";
          }
          break;
      }

      if (validationError) {
        return res.status(400).json({ message: validationError });
      }

      // Parse location if provided by client
      const locationData = req.body.location
        ? (() => {
            try {
              const loc =
                typeof req.body.location === "string"
                  ? JSON.parse(req.body.location)
                  : req.body.location;
              return {
                lat: loc.lat ?? null,
                lng: loc.lng ?? null,
                accuracy: loc.accuracy ?? null,
                recordedAt: loc.recordedAt
                  ? new Date(loc.recordedAt)
                  : new Date(),
              };
            } catch {
              return null;
            }
          })()
        : null;

      // Create collection with properly structured paymentDetails
      const collection = new Collection({
        bill,
        amountCollected: amount,
        paymentMode,
        paymentDetails:
          paymentMode === "Cash"
            ? {
                receiptNumber:
                  parsedPaymentDetails?.receiptNumber || "Money Received",
              }
            : parsedPaymentDetails,
        collectedBy: req.user._id,
        remarks,
        collectedOn: parseCollectedOn(collectedOn),
        screenshotPath: req.file ? req.file.path : null,
        ...(locationData && { location: locationData }),
      });

      await collection.save();

      // Update bill status
      const newDueAmount = existingBill.dueAmount - amount;
      await Bill.findByIdAndUpdate(bill, {
        dueAmount: newDueAmount,
        status: newDueAmount <= 0 ? "Paid" : "Partially Paid",
      });

      // Respond with populated data
      const result = await Collection.findById(collection._id)
        .populate("bill", "billNumber retailer amount dueAmount billDate brand")
        .populate("collectedBy", "name");

      res.status(201).json(result);

      // Auto-trigger WhatsApp in background (non-blocking)
      setImmediate(() => triggerWhatsApp(collection._id).catch(() => {}));
    } catch (err) {
      console.error("Collection error:", err);
      res.status(500).json({
        message: "Failed to record collection",
        error: process.env.NODE_ENV === "development" ? err.message : undefined,
      });
    }
  },
);

// Create a collection split across multiple bills of the same retailer
router.post(
  "/split",
  protect,
  uploadScreenshot.single("screenshot"),
  async (req, res) => {
    try {
      const { allocations, paymentMode, remarks, paymentDetails, collectedOn } =
        req.body;

      const parsedAllocations =
        typeof allocations === "string" ? JSON.parse(allocations) : allocations;
      const parsedPaymentDetails =
        typeof paymentDetails === "string"
          ? JSON.parse(paymentDetails)
          : paymentDetails;

      if (
        !Array.isArray(parsedAllocations) ||
        parsedAllocations.length === 0 ||
        !paymentMode ||
        !collectedOn
      ) {
        return res.status(400).json({
          message: "Allocations, payment mode and collection date are required",
        });
      }

      // Validate payment details based on payment mode
      let validationError;
      switch (paymentMode) {
        case "upi":
          if (!parsedPaymentDetails?.upiId) {
            validationError = "UPI ID is required for UPI payments";
          }
          break;
        case "cheque":
          if (
            !parsedPaymentDetails?.chequeNumber ||
            !parsedPaymentDetails?.bankName
          ) {
            validationError =
              "Cheque number and bank name are required for cheque payments";
          }
          break;
        case "bank_transfer":
          if (
            !parsedPaymentDetails?.transactionId ||
            !parsedPaymentDetails?.bankName
          ) {
            validationError =
              "Transaction ID and bank name are required for bank transfers";
          }
          break;
      }
      if (validationError) {
        return res.status(400).json({ message: validationError });
      }

      // Validate each allocation against its bill's current due amount
      const validatedAllocations = [];
      for (const alloc of parsedAllocations) {
        const amount = parseFloat(alloc.amount);
        if (!alloc.billId || isNaN(amount) || amount <= 0) {
          return res.status(400).json({
            message: "Each allocation needs a valid bill and a positive amount",
          });
        }
        if (!/^\d+(\.\d{1,2})?$/.test(String(alloc.amount))) {
          return res.status(400).json({
            message: "Amounts must have up to 2 decimal places",
          });
        }

        const bill = await Bill.findById(alloc.billId);
        if (!bill) {
          return res
            .status(404)
            .json({ message: `Bill ${alloc.billId} not found` });
        }
        if (amount > bill.dueAmount) {
          return res.status(400).json({
            message: `Amount for bill ${bill.billNumber} cannot exceed its due of ${bill.dueAmount.toFixed(2)}`,
          });
        }

        validatedAllocations.push({ bill, amount });
      }

      const paymentGroupId = new mongoose.Types.ObjectId().toString();
      const finalPaymentDetails =
        paymentMode === "Cash"
          ? {
              receiptNumber:
                parsedPaymentDetails?.receiptNumber || "Money Received",
            }
          : parsedPaymentDetails;

      // Parse location if provided
      const splitLocationData = req.body.location
        ? (() => {
            try {
              const loc =
                typeof req.body.location === "string"
                  ? JSON.parse(req.body.location)
                  : req.body.location;
              return {
                lat: loc.lat ?? null,
                lng: loc.lng ?? null,
                accuracy: loc.accuracy ?? null,
                recordedAt: loc.recordedAt
                  ? new Date(loc.recordedAt)
                  : new Date(),
              };
            } catch {
              return null;
            }
          })()
        : null;

      const createdCollections = [];
      for (const { bill, amount } of validatedAllocations) {
        const collection = new Collection({
          bill: bill._id,
          amountCollected: amount,
          paymentMode,
          paymentDetails: finalPaymentDetails,
          collectedBy: req.user._id,
          remarks,
          collectedOn: parseCollectedOn(collectedOn),
          screenshotPath: req.file ? req.file.path : null,
          paymentGroupId,
          ...(splitLocationData && { location: splitLocationData }),
        });
        await collection.save();
        createdCollections.push(collection);

        const newDueAmount = bill.dueAmount - amount;
        await Bill.findByIdAndUpdate(bill._id, {
          dueAmount: newDueAmount,
          status: newDueAmount <= 0 ? "Paid" : "Partially Paid",
        });
      }

      const results = await Collection.find({
        _id: { $in: createdCollections.map((c) => c._id) },
      })
        .populate("bill", "billNumber retailer amount dueAmount billDate brand")
        .populate("collectedBy", "name");

      res.status(201).json({ paymentGroupId, collections: results });

      // Auto-trigger WhatsApp in background: one receipt per bill to the
      // retailer, but only ONE admin notification for the whole group.
      setImmediate(() => {
        triggerGroupWhatsApp(paymentGroupId).catch(() => {});
      });
    } catch (err) {
      console.error("Split collection error:", err);
      res.status(500).json({
        message: "Failed to record split collection",
        error: process.env.NODE_ENV === "development" ? err.message : undefined,
      });
    }
  },
);

router.get("/", protect, async (req, res) => {
  try {
    const { search, startDate, endDate } = req.query;
    // Admins and verifiers see all collections.
    // Other staff see their own + any additional staff assigned via viewableStaff.
    const canSeeAll =
      req.user.role === "admin" ||
      req.user.permissions?.collections?.verify === true;

    let filter = {};
    if (!canSeeAll) {
      const viewableStaff = req.user.permissions?.collections?.viewableStaff || [];
      const allowedIds = [req.user._id, ...viewableStaff];
      filter = { collectedBy: { $in: allowedIds } };
    }

    if (search) {
      const bills = await Bill.find({
        $or: [
          { billNumber: { $regex: search, $options: "i" } },
          { retailer: { $regex: search, $options: "i" } },
        ],
      }).select("_id");

      filter.bill = { $in: bills.map((b) => b._id) };
    }

    if (startDate || endDate) {
      filter.collectedOn = {};
      if (startDate) filter.collectedOn.$gte = new Date(startDate);
      if (endDate) filter.collectedOn.$lte = new Date(endDate);
    }

    const collections = await Collection.find(filter)
      .populate("bill", "billNumber retailer brand")
      .populate("collectedBy", "name")
      .sort({ collectedOn: -1 });

    res.json(collections);
  } catch (err) {
    res.status(500).json({
      message: "Failed to fetch collections",
      error: err.message,
    });
  }
});

// Get collections for a specific bill (protected)
router.get("/bill/:billId", protect, async (req, res) => {
  try {
    const collections = await Collection.find({ bill: req.params.billId })
      .populate("collectedBy", "name")
      .sort({ collectedOn: -1 });

    res.json(collections);
  } catch (err) {
    res.status(500).json({
      message: "Failed to fetch bill collections",
      error: err.message,
    });
  }
});

// ── WhatsApp logs (admin) ─────────────────────────────────────────────────────
router.get("/whatsapp-logs", protect, adminOnly, async (req, res) => {
  try {
    const { status, search, page = 1, limit = 200 } = req.query;
    const filter = {};
    if (status && status !== "all") filter.whatsappStatus = status;

    if (search) {
      const matchingBills = await Bill.find({
        retailer: { $regex: search, $options: "i" },
      }).select("_id");
      filter.bill = { $in: matchingBills.map((b) => b._id) };
    }

    const collections = await Collection.find(filter)
      .populate("bill", "billNumber retailer amount dueAmount billDate brand")
      .populate("collectedBy", "name")
      .sort({ collectedOn: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    // Attach retailer phone from Retailer collection
    const retailerNames = [
      ...new Set(collections.map((c) => c.bill?.retailer).filter(Boolean)),
    ];
    const retailers = await Retailer.find({
      name: { $in: retailerNames },
    }).select("name phone");
    const phoneMap = {};
    retailers.forEach((r) => {
      phoneMap[r.name] = r.phone || null;
    });

    const enriched = collections.map((c) => ({
      _id: c._id,
      billNumber: c.bill?.billNumber || "N/A",
      retailerName: c.bill?.retailer || "Unknown",
      retailerPhone: phoneMap[c.bill?.retailer] || null,
      amount: c.amountCollected,
      paymentMode: c.paymentMode,
      collectedBy: c.collectedBy?.name || "Staff",
      collectedOn: c.collectedOn,
      whatsappStatus: c.whatsappStatus || "pending",
      whatsappSentAt: c.whatsappSentAt || null,
      whatsappConfirmedAt: c.whatsappConfirmedAt || null,
      whatsappConfirmedBy: c.whatsappConfirmedBy || null,
      paymentGroupId: c.paymentGroupId || null,
    }));

    res.json(enriched);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Failed to fetch WhatsApp logs", error: err.message });
  }
});

// ── Manual WhatsApp send / resend ─────────────────────────────────────────────
router.post("/:id/send-whatsapp", protect, async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id);
    if (!collection) {
      return res.status(404).json({ message: "Collection not found" });
    }

    const result = await triggerWhatsApp(req.params.id);

    res.json({
      success: true,
      whatsappStatus: result.whatsappStatus,
      hasPhone: !!result.retailerPhone,
      message: result.retailerPhone
        ? "WhatsApp receipt sent successfully"
        : "No phone number found for this retailer — please add one first",
    });
  } catch (err) {
    console.error("Manual WhatsApp send error:", err.message);
    await Collection.findByIdAndUpdate(req.params.id, {
      whatsappStatus: "pending",
    }).catch(() => {});
    res.status(500).json({
      success: false,
      message: err.message || "Failed to send WhatsApp message",
    });
  }
});

// Resend WhatsApp for an entire split-payment group in one go — sends each
// bill's receipt to the retailer but only ONE admin notification, so retrying
// a 3-bill split sends 1 admin message instead of 3.
router.post(
  "/group/:paymentGroupId/send-whatsapp",
  protect,
  async (req, res) => {
    try {
      const result = await triggerGroupWhatsApp(req.params.paymentGroupId);

      res.json({
        success: true,
        whatsappStatus: result.whatsappStatus,
        hasPhone: !!result.retailerPhone,
        message: result.retailerPhone
          ? "WhatsApp receipts sent successfully"
          : "No phone number found for this retailer — please add one first",
      });
    } catch (err) {
      console.error("Group WhatsApp send error:", err.message);
      res.status(500).json({
        success: false,
        message: err.message || "Failed to send WhatsApp message",
      });
    }
  },
);

// ── Verify staff entries against the accounts voucher Excel ──────────────────
// Preview by default; ?commit=true saves. Never creates collections or changes dues.
const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.post(
  "/import-verify",
  protect,
  checkPermission("collections", "verify"),
  uploadExcel.single("file"),
  async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "Excel file is required" });

      let rows;
      try {
        rows = parseSheet(req.file.buffer);
      } catch (err) {
        return res.status(400).json({ message: err.message });
      }

      const commit = req.query.commit === "true";
      const imported = new Set(
        await Collection.distinct("voucherNo", {
          voucherNo: { $in: rows.map((r) => r.voucherNo) },
        }),
      );
      const candidates = await Collection.find({ verificationStatus: { $ne: "verified" } })
        .select("bill amountCollected paymentMode collectedOn paymentGroupId paymentDetails.chequeNumber")
        .populate("bill", "billNumber retailer")
        .lean();
      const relatedTo = buildIndex(candidates);
      const writes = []; // saved in one bulkWrite after the loop
      const failed = new Map(); // entry id -> reason, for not_verified

      const used = new Set();
      const results = [];
      // One JSON object per line: progress while checking, then the results
      res.set({
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
      for (const [i, row] of rows.entries()) {
        if (i % 25 === 0) {
          res.write(JSON.stringify({ done: i, total: rows.length }) + "\n");
          await new Promise(setImmediate); // let the progress line flush
        }
        const out = { voucherNo: row.voucherNo, party: row.party, amount: row.amount };
        const skip = (status, reason) => results.push({ ...out, status, reason });

        if (!/SUNDRY DEBTORS/i.test(row.group)) {
          skip("skipped", "Not a debtor receipt");
        } else if (!row.voucherNo || !row.date || !(row.amount > 0)) {
          skip("unmatched", "Missing voucher no, date or amount");
        } else if (imported.has(row.voucherNo)) {
          skip("skipped", "Voucher already imported");
        } else {
          const related = relatedTo(row);
          const { matched, reason } = matchRow(row, related, used);
          if (!matched.length) {
            referredEntries(row, related).forEach((c) =>
              failed.set(String(c._id), `Excel voucher ${row.voucherNo}: ${reason}`),
            );
            skip("unmatched", reason);
            continue;
          }
          matched.forEach((c) => used.add(String(c._id)));
          imported.add(row.voucherNo); // repeated voucher inside one file
          writes.push({
            updateMany: {
              filter: { _id: { $in: matched.map((c) => c._id) }, verificationStatus: { $ne: "verified" } },
              update: {
                voucherNo: row.voucherNo,
                verificationStatus: "verified",
                verifiedAt: new Date(),
                verifiedBy: req.user._id,
                verificationRemarks: `Excel voucher ${row.voucherNo}`,
              },
            },
          });
          results.push({
            ...out,
            status: "matched",
            reason: matched.map((c) => `#${c.bill.billNumber} (${c.amountCollected})`).join(", "),
          });
        }
      }

      if (commit) {
        failed.forEach((remarks, id) => {
          if (used.has(id)) return; // matched by another voucher in this file
          writes.push({
            updateOne: {
              filter: { _id: id, verificationStatus: { $ne: "verified" } },
              update: {
                verificationStatus: "not_verified",
                verifiedAt: new Date(),
                verifiedBy: req.user._id,
                verificationRemarks: remarks,
              },
            },
          });
        });
        if (writes.length) await Collection.bulkWrite(writes);
      }

      res.end(JSON.stringify({ committed: commit, results }) + "\n");
    } catch (err) {
      console.error("Voucher import error:", err);
      // headers already sent: report the failure as the last line
      if (res.headersSent) return res.end(JSON.stringify({ message: "Failed to import vouchers" }) + "\n");
      res.status(500).json({ message: "Failed to import vouchers", error: err.message });
    }
  },
);

// ── Verification of a collection (admin, or staff with collections.verify permission) ──
router.patch(
  "/:id/verify",
  protect,
  checkPermission("collections", "verify"),
  async (req, res) => {
    try {
      const { status, remarks, lastFiveDigits } = req.body;

      // Find the collection first so we can do digit matching (lean = plain JS object)
      const existing = await Collection.findById(req.params.id).lean();
      if (!existing)
        return res.status(404).json({ message: "Collection not found" });

      let resolvedStatus = status;

      // If lastFiveDigits provided, auto-determine status by matching payment reference
      if (lastFiveDigits && lastFiveDigits.trim().length > 0) {
        const digits = lastFiveDigits
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "");
        const pd = existing.paymentDetails || {};
        const mode = (existing.paymentMode || "").toLowerCase();

        // Collect ALL possible reference fields and pick the first non-empty one
        let candidates = [];
        if (mode === "upi") {
          candidates = [pd.transactionId, pd.upiTransactionId, pd.upiId];
        } else if (mode === "cheque") {
          candidates = [pd.chequeNumber, pd.chequeNo];
        } else if (mode === "bank_transfer") {
          candidates = [pd.transactionId, pd.bankTransactionId];
        } else if (mode === "cash") {
          candidates = [pd.receiptNumber];
        }

        const ref = (
          candidates.find((v) => v && String(v).trim().length > 0) || ""
        )
          .toString()
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "");

        console.log(
          `[Verify] mode=${mode} digits="${digits}" ref="${ref}" ref_last5="${ref.slice(-digits.length)}" pd=`,
          JSON.stringify(pd),
        );

        const matches = ref.length > 0 && ref.slice(-digits.length) === digits;
        resolvedStatus = matches ? "verified" : "not_verified";
      }

      if (!["verified", "not_verified"].includes(resolvedStatus)) {
        return res.status(400).json({
          message: "Status must be 'verified' or 'not_verified'",
        });
      }

      const collection = await Collection.findByIdAndUpdate(
        req.params.id,
        {
          verificationStatus: resolvedStatus,
          verifiedAt: new Date(),
          verifiedBy: req.user._id,
          verificationRemarks: (remarks || "").trim(),
        },
        { new: true },
      )
        .populate("bill", "billNumber retailer amount dueAmount billDate brand")
        .populate("collectedBy", "name")
        .populate("verifiedBy", "name");

      res.json({ ...collection.toObject(), matchResult: resolvedStatus });
    } catch (err) {
      res.status(500).json({
        message: "Failed to update verification status",
        error: err.message,
      });
    }
  },
);

// Admin edit a collection entry
router.put("/:id", protect, adminOnly, async (req, res) => {
  try {
    const { amountCollected, paymentMode, paymentDetails, remarks, collectedOn } = req.body;

    const update = {};
    if (amountCollected !== undefined) update.amountCollected = Number(amountCollected);
    if (paymentMode !== undefined) update.paymentMode = paymentMode;
    if (paymentDetails !== undefined) update.paymentDetails = paymentDetails;
    if (remarks !== undefined) update.remarks = remarks;
    if (collectedOn !== undefined) update.collectedOn = new Date(collectedOn);

    const collection = await Collection.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true },
    )
      .populate("bill", "billNumber retailer amount dueAmount billDate brand")
      .populate("collectedBy", "name");

    if (!collection) return res.status(404).json({ message: "Collection not found" });

    res.json(collection);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
