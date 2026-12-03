const router = require("express").Router();
const crypto = require("crypto");
const multer = require("multer");
const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const auth = require("../middleware/auth");
const Document = require("../models/Document");
const { s3, BUCKET } = require("../s3");
const { pick, ownsFolder } = require("./helpers");

// The browser already encrypted the file, so S3 only ever receives ciphertext.
// Files are buffered in memory (15 MB cap) and then sent to the bucket.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const publicFields = "-objectKey";

router.use(auth);

router.get("/", async (req, res, next) => {
  try {
    const folder = req.query.folder || null;
    if (!(await ownsFolder(req.userId, folder, "documents"))) return res.status(404).json({ error: "Folder not found" });
    res.json(await Document.find({ owner: req.userId, folder }).select(publicFields).sort({ createdAt: -1 }));
  } catch (e) { next(e); }
});

router.post("/", upload.single("file"), async (req, res, next) => {
  let objectKey;
  try {
    const { folder, nameBlob, keyBlob } = req.body;
    if (!req.file || !nameBlob || !keyBlob) return res.status(400).json({ error: "Invalid input" });
    if (!(await ownsFolder(req.userId, folder, "documents"))) return res.status(404).json({ error: "Folder not found" });

    objectKey = `${req.userId}/${crypto.randomBytes(16).toString("hex")}.enc`;
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: objectKey,
        Body: req.file.buffer,
        ContentType: "application/octet-stream",
        ServerSideEncryption: "AES256", // S3 encrypts at rest too, on top of our own encryption
      })
    );

    const doc = await Document.create({
      owner: req.userId, folder: folder || null, nameBlob, keyBlob,
      locked: req.body.locked === "true", lockSalt: req.body.lockSalt || null,
      objectKey,
    });
    res.status(201).json(await Document.findById(doc._id).select(publicFields));
  } catch (e) {
    // don't leave an orphaned object in the bucket if saving the record failed
    if (objectKey) s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: objectKey })).catch(() => {});
    next(e);
  }
});

// Move to another folder, or add/remove the extra password.
router.patch("/:id", async (req, res, next) => {
  try {
    const update = pick(req.body, ["nameBlob", "keyBlob", "locked", "lockSalt", "folder"]);
    if ("folder" in update && !(await ownsFolder(req.userId, update.folder, "documents")))
      return res.status(404).json({ error: "Folder not found" });
    const doc = await Document.findOneAndUpdate({ _id: req.params.id, owner: req.userId }, update, { new: true }).select(publicFields);
    if (!doc) return res.status(404).json({ error: "Not found" });
    res.json(doc);
  } catch (e) { next(e); }
});

router.get("/:id/download", async (req, res, next) => {
  try {
    const doc = await Document.findOne({ _id: req.params.id, owner: req.userId });
    if (!doc) return res.status(404).json({ error: "Not found" });
    let object;
    try {
      object = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: doc.objectKey }));
    } catch (e) {
      if (e.name === "NoSuchKey") return res.status(404).json({ error: "File is missing from storage" });
      throw e;
    }
    res.setHeader("Content-Type", "application/octet-stream");
    if (object.ContentLength) res.setHeader("Content-Length", object.ContentLength);
    object.Body.on("error", next).pipe(res);
  } catch (e) { next(e); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const doc = await Document.findOneAndDelete({ _id: req.params.id, owner: req.userId });
    if (!doc) return res.status(404).json({ error: "Not found" });
    s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: doc.objectKey })).catch((e) =>
      console.error("S3 delete failed for", doc.objectKey, e.name)
    );
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
