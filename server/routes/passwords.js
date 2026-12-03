const router = require("express").Router();
const auth = require("../middleware/auth");
const VaultItem = require("../models/VaultItem");
const { pick, ownsFolder } = require("./helpers");

router.use(auth);

router.get("/", async (req, res, next) => {
  try {
    const folder = req.query.folder || null;
    if (!(await ownsFolder(req.userId, folder, "passwords"))) return res.status(404).json({ error: "Folder not found" });
    res.json(await VaultItem.find({ owner: req.userId, folder }).sort({ createdAt: -1 }));
  } catch (e) { next(e); }
});

router.post("/", async (req, res, next) => {
  try {
    const { folder, nameBlob, blob, keyBlob } = req.body;
    if (!nameBlob || !blob || !keyBlob) return res.status(400).json({ error: "Invalid input" });
    if (!(await ownsFolder(req.userId, folder, "passwords"))) return res.status(404).json({ error: "Folder not found" });
    res.status(201).json(
      await VaultItem.create({
        owner: req.userId, folder: folder || null, nameBlob, blob, keyBlob,
        locked: !!req.body.locked, lockSalt: req.body.lockSalt || null,
      })
    );
  } catch (e) { next(e); }
});

// Edit contents, move to another folder, or add/remove the extra password.
router.patch("/:id", async (req, res, next) => {
  try {
    const update = pick(req.body, ["nameBlob", "blob", "keyBlob", "locked", "lockSalt", "folder"]);
    if ("folder" in update && !(await ownsFolder(req.userId, update.folder, "passwords")))
      return res.status(404).json({ error: "Folder not found" });
    const item = await VaultItem.findOneAndUpdate({ _id: req.params.id, owner: req.userId }, update, { new: true });
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json(item);
  } catch (e) { next(e); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const item = await VaultItem.findOneAndDelete({ _id: req.params.id, owner: req.userId });
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
