const mongoose = require("mongoose");

// A folder is just encrypted data to the server.
//   nameBlob : folder name, encrypted with the PARENT folder's key
//   keyBlob  : this folder's own random key, wrapped by the parent key
//              (and by the extra-password key too when `locked` is true)
const folderSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["passwords", "documents", "secrets"], required: true },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null, index: true },
    nameBlob: { type: String, required: true },
    keyBlob: { type: String, required: true },
    locked: { type: Boolean, default: false },
    lockSalt: { type: String, default: null }, // public salt used to derive the extra-password key
  },
  { timestamps: true }
);

module.exports = mongoose.model("Folder", folderSchema);
