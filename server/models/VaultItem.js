const mongoose = require("mongoose");

//   nameBlob : {site, label}, encrypted with the containing folder's key
//   blob     : {username, password, notes}, encrypted with this entry's own key
//   keyBlob  : the entry's key, wrapped by the folder key (+ extra-password key if locked)
const vaultItemSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    folder: { type: mongoose.Schema.Types.ObjectId, ref: "Folder", default: null, index: true },
    nameBlob: { type: String, required: true },
    blob: { type: String, required: true },
    keyBlob: { type: String, required: true },
    locked: { type: Boolean, default: false },
    lockSalt: { type: String, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("VaultItem", vaultItemSchema);
