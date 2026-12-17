const router = require("express").Router();
const auth = require("../middleware/auth");
const Folder = require("../models/Folder");
const VaultItem = require("../models/VaultItem");
const Document = require("../models/Document");
const Secret = require("../models/Secret");
const { pick, ownsFolder } = require("./helpers");

const KINDS = ["passwords", "documents", "secrets"];
router.use(auth);

router.get("/", async (req, res, next) => {
  try {
    const { kind, parent } = req.query;
    if (!KINDS.includes(kind)) return res.status(400).json({ error: "Invalid kind" });
    if (!(await ownsFolder(req.userId, parent, kind))) return res.status(404).json({ error: "Folder not found" });
    res.json(await Folder.find({ owner: req.userId, kind, parent: parent || null }).sort({ createdAt: 1 }));
  } catch (e) { next(e); }
});

router.post("/", async (req, res, next) => {
  try {
    const { kind, parent, nameBlob, keyBlob } = req.body;
    if (!KINDS.includes(kind) || !nameBlob || !keyBlob) return res.status(400).json({ error: "Invalid input" });
    if (!(await ownsFolder(req.userId, parent, kind))) return res.status(404).json({ error: "Parent folder not found" });
    const folder = await Folder.create({
      owner: req.userId, kind, parent: parent || null, nameBlob, keyBlob,
      locked: !!req.body.locked, lockSalt: req.body.lockSalt || null,
    });
    res.status(201).json(folder);
  } catch (e) { next(e); }
});

// Used to add or remove the extra password (re-wrapped key) on a folder.
router.patch("/:id", async (req, res, next) => {
  try {
    const folder = await Folder.findOneAndUpdate(
      { _id: req.params.id, owner: req.userId },
      pick(req.body, ["keyBlob", "locked", "lockSalt"]),
      { new: true }
    );
    if (!folder) return res.status(404).json({ error: "Not found" });
    res.json(folder);
  } catch (e) { next(e); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = req.params.id;
    const folder = await Folder.findOne({ _id: id, owner: req.userId });
    if (!folder) return res.status(404).json({ error: "Not found" });
    const notEmpty =
      (await Folder.exists({ parent: id })) || (await VaultItem.exists({ folder: id })) || (await Document.exists({ folder: id })) || (await Secret.exists({ folder: id }));
    if (notEmpty) return res.status(409).json({ error: "This folder isn't empty. Move or delete what's inside first." });
    await folder.deleteOne();
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
