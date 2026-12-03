const mongoose = require("mongoose");

//   nameBlob : {name, mimeType, size}, encrypted with the containing folder's key
//   keyBlob  : the file's key, wrapped by the folder key (+ extra-password key if locked)
//   objectKey : where the encrypted file lives in the S3 bucket
const documentSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    folder: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null, index: true },
    nameBlob: { type: String, required: true },
    keyBlob: { type: String, required: true },
    locked: { type: Boolean, default: false },
    lockSalt: { type: String, default: null },
    objectKey: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Document", documentSchema);
