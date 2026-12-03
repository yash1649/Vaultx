const mongoose = require("mongoose");
const Folder = require("../models/Folder");

// Copy only the listed keys that are present in the request body.
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));

// True for the root (no folder) or a folder this user owns, of the given kind.
async function ownsFolder(userId, folderId, kind) {
  if (!folderId) return true;
  if (!mongoose.isValidObjectId(folderId)) return false;
  return !!(await Folder.exists({ _id: folderId, owner: userId, kind }));
}

module.exports = { pick, ownsFolder };
