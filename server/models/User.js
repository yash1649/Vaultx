const mongoose = require("mongoose");

// The server never sees the real password: the client sends a derived "authHash",
// which we bcrypt again before storing.
const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    authHashBcrypt: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
