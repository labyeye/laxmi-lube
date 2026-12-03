const express = require("express");
const router = express.Router();
const User = require("../models/User");
const {
  protect,
  adminOnly,
  companyFilter,
} = require("../middleware/authMiddleware");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");

const PHOTO_DIR = "uploads/users";
// The extension comes from this list, never from the uploaded filename.
const PHOTO_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const photoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(PHOTO_DIR, { recursive: true });
      cb(null, PHOTO_DIR);
    },
    filename: (req, file, cb) =>
      cb(null, crypto.randomBytes(16).toString("hex") + PHOTO_TYPES[file.mimetype]),
  }),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) =>
    PHOTO_TYPES[file.mimetype]
      ? cb(null, true)
      : cb(new Error("Only JPG, PNG or WebP images are allowed")),
}).single("photo");

const removeFile = (p) => p && fs.unlink(path.normalize(p), () => {});

const savePhoto = (getId) => (req, res) =>
  photoUpload(req, res, async (err) => {
    if (err) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "Photo must be under 3 MB" : err.message;
      return res.status(400).json({ message });
    }
    if (!req.file) return res.status(400).json({ message: "Choose a photo" });
    try {
      const user = await User.findById(getId(req));
      if (!user) {
        removeFile(req.file.path);
        return res.status(404).json({ message: "User not found" });
      }
      const old = user.photo;
      const photo = `${PHOTO_DIR}/${req.file.filename}`;
      await User.updateOne({ _id: user._id }, { $set: { photo } });
      removeFile(old);
      res.json({ photo });
    } catch (e) {
      removeFile(req.file.path);
      res.status(400).json({ message: "Error saving photo", error: e.message });
    }
  });

router.post("/me/photo", protect, savePhoto((req) => req.user._id));
router.post("/:id/photo", protect, adminOnly, savePhoto((req) => req.params.id));

router.get("/", protect, adminOnly, async (req, res) => {
  try {
    const users = await User.find(companyFilter(req))
      .select("-password")
      .populate("company", "name code");
    res.json(users);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error fetching users", error: err.message });
  }
});

router.post("/", protect, adminOnly, async (req, res) => {
  try {
    const { name, email, password, role, company } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "Email is already taken" });
    }

    const user = new User({
      name,
      email,
      password,
      role,
      company: company || undefined,
    });

    await user.save();

    const userResponse = user.toObject();
    delete userResponse.password;

    res.status(201).json(userResponse);
  } catch (err) {
    res.status(400).json({ message: "Error adding user", error: err.message });
  }
});

router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    await User.findByIdAndDelete(req.params.id);
    removeFile(user.photo);
    res.json({ message: "User deleted successfully" });
  } catch (err) {
    res
      .status(400)
      .json({ message: "Error deleting user", error: err.message });
  }
});

router.put("/:id", protect, adminOnly, async (req, res) => {
  try {
    const { name, email, password, role, permissions, company } = req.body;
    const updateData = {};

    if (name) updateData.name = name;
    if (email) updateData.email = email;
    if (role) updateData.role = role;
    if (permissions) updateData.permissions = permissions;
    if (company) updateData.company = company;

    if (password) {
      const salt = await bcrypt.genSalt(10);
      updateData.password = await bcrypt.hash(password, salt);
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { new: true },
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(updatedUser);
  } catch (err) {
    res
      .status(400)
      .json({ message: "Error updating user", error: err.message });
  }
});

// Update user permissions
router.patch("/:id/permissions", protect, adminOnly, async (req, res) => {
  try {
    const { permissions } = req.body;

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { permissions } },
      { new: true },
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(updatedUser);
  } catch (err) {
    res
      .status(400)
      .json({ message: "Error updating permissions", error: err.message });
  }
});
// Add this to userRoutes.js
router.get("/me", protect, async (req, res) => {
  try {
    // req.user is populated by the protect middleware
    const user = await User.findById(req.user._id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});
router.get("/staff", protect, adminOnly, async (req, res) => {
  try {
    const staffMembers = await User.find({
      role: "staff",
      ...companyFilter(req),
    }).select("-password");
    res.json(staffMembers);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error fetching staff members", error: err.message });
  }
});
router.get("/:id", protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json(user);
  } catch (err) {
    res
      .status(400)
      .json({ message: "Error fetching user", error: err.message });
  }
});

module.exports = router;
