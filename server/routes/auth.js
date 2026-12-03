const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

const isHex64 = (s) => typeof s === "string" && /^[0-9a-f]{64}$/i.test(s);
const sign = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "2h" });

router.post("/register", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    const { authHash } = req.body;
    if (!email || !isHex64(authHash)) return res.status(400).json({ error: "Invalid input" });
    if (await User.findOne({ email })) return res.status(409).json({ error: "Email already registered" });
    const user = await User.create({ email, authHashBcrypt: await bcrypt.hash(authHash, 12) });
    res.status(201).json({ token: sign(user) });
  } catch (e) {
    next(e);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    const { authHash } = req.body;
    if (!email || !isHex64(authHash)) return res.status(400).json({ error: "Invalid input" });
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(authHash, user.authHashBcrypt)))
      return res.status(401).json({ error: "Wrong email or password" });
    res.json({ token: sign(user) });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
