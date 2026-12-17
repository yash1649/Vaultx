const router = require("express").Router();
const auth = require("../middleware/auth");
const Secret = require("../models/Secret");
const { pick, ownsFolder } = require("./helpers");

const KIND = "secrets";
router.use(auth);

router.get("/", async (req, res, next) => {
  try {
    const folder = req.query.folder || null;
    if (!(await ownsFolder(req.userId, folder, KIND))) return res.status(404).json({ error: "Folder not found" });
    res.json(await Secret.find({ owner: req.userId, folder }).sort({ createdAt: -1 }));
  } catch (e) { next(e); }
});

// Create one secret, or many at once ({ items: [...] }) for .env imports.
router.post("/", async (req, res, next) => {
  try {
    const list = Array.isArray(req.body.items) ? req.body.items : [req.body];
    if (list.length === 0 || list.length > 200) return res.status(400).json({ error: "Send between 1 and 200 secrets" });
    if (list.some((s) => !s || !s.nameBlob || !s.blob || !s.keyBlob)) return res.status(400).json({ error: "Invalid input" });
    const folder = req.body.folder || null;
    if (!(await ownsFolder(req.userId, folder, KIND))) return res.status(404).json({ error: "Folder not found" });
    const docs = await Secret.insertMany(
      list.map((s) => ({
        owner: req.userId, folder, nameBlob: s.nameBlob, blob: s.blob, keyBlob: s.keyBlob,
        locked: !!s.locked, lockSalt: s.lockSalt || null,
      }))
    );
    res.status(201).json(Array.isArray(req.body.items) ? docs : docs[0]);
  } catch (e) { next(e); }
});

// Edit contents, move to another folder, or add/remove the extra password.
router.patch("/:id", async (req, res, next) => {
  try {
    const update = pick(req.body, ["nameBlob", "blob", "keyBlob", "locked", "lockSalt", "folder"]);
    if ("folder" in update && !(await ownsFolder(req.userId, update.folder, KIND)))
      return res.status(404).json({ error: "Folder not found" });
    const item = await Secret.findOneAndUpdate({ _id: req.params.id, owner: req.userId }, update, { new: true });
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json(item);
  } catch (e) { next(e); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const item = await Secret.findOneAndDelete({ _id: req.params.id, owner: req.userId });
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
