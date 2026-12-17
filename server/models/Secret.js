const mongoose = require("mongoose");

// A developer secret (env variable, API key, token, DB URL, private key...).
//   nameBlob : {name, type, environment, rotateDays, rotatedAt, notes?}, encrypted with the containing folder's key
//   blob     : {value}, encrypted with this secret's own key
//   keyBlob  : the secret's key, wrapped by the folder key (+ extra-password key if locked)
const secretSchema = new mongoose.Schema(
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

module.exports = mongoose.model("Secret", secretSchema);
