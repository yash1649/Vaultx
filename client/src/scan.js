// Vault scanner used by the security report. Runs entirely in the browser.
import { api } from "./api.js";
import { decryptJSON, lockKeyFrom, unpackKey } from "./crypto.js";
import { buildReport, checkPwned, rotationStatus } from "./security.js";

// Walks every folder of one kind, decrypting with keys derived from the master key.
// Locked folders need their extra password (pws[folderId]); without it they are returned in `skipped`.
export async function crawl(kind, listItems, rootKey, pws) {
  const items = [];
  const skipped = [];
  const queue = [{ id: null, key: rootKey, path: "Home" }];
  while (queue.length) {
    const here = queue.shift();
    const [rows, folders] = await Promise.all([listItems(here.id), api.listFolders(kind, here.id)]);
    for (const row of rows) items.push({ row, key: here.key, path: here.path });
    for (const f of folders) {
      let name;
      try {
        name = (await decryptJSON(here.key, f.nameBlob)).name;
      } catch {
        continue;
      }
      const path = `${here.path} / ${name}`;
      const node = { id: f._id, type: "folder", name, path, kind };
      try {
        if (f.locked && !pws[f._id]) { skipped.push({ ...node, reason: "locked" }); continue; }
        const lockKey = f.locked ? await lockKeyFrom(pws[f._id], f.lockSalt) : null;
        queue.push({ id: f._id, key: await unpackKey(here.key, f.keyBlob, f.locked, lockKey), path });
      } catch {
        delete pws[f._id];
        skipped.push({ ...node, reason: "wrong" });
      }
    }
  }
  return { items, skipped };
}

// pws: { [folderOrEntryId]: extra password } typed by the person for this scan.
export async function scanVault({ encKey, pws, useHibp, cache, onProgress = () => {} }) {
  onProgress("Reading your passwords…");
  const pw = await crawl("passwords", api.listPasswords, encKey, pws);
  const skipped = [...pw.skipped];
  const entries = [];
  for (const { row, key, path } of pw.items) {
    let meta;
    try {
      meta = await decryptJSON(key, row.nameBlob);
    } catch {
      continue;
    }
    const node = { id: row._id, type: "entry", name: meta.site, path, kind: "passwords" };
    try {
      if (row.locked && !pws[row._id]) { skipped.push({ ...node, reason: "locked" }); continue; }
      const lockKey = row.locked ? await lockKeyFrom(pws[row._id], row.lockSalt) : null;
      const dek = await unpackKey(key, row.keyBlob, row.locked, lockKey);
      const data = await decryptJSON(dek, row.blob);
      entries.push({ id: row._id, site: meta.site, label: meta.label, username: data.username, password: data.password || "", path, updatedAt: row.updatedAt });
    } catch {
      delete pws[row._id];
      skipped.push({ ...node, reason: "wrong" });
    }
  }

  let pwned = new Map();
  let breachChecked = false;
  let warn = "";
  if (useHibp && entries.length) {
    onProgress("Checking known data breaches…");
    const r = await checkPwned(entries.map((e) => e.password), cache, (d, t) => onProgress(`Checking known data breaches… ${d}/${t}`));
    pwned = r.counts;
    breachChecked = r.failed === 0;
    if (r.failed) warn = "Some breach lookups failed (are you offline?), so the breach results may be incomplete. Run the scan again to retry.";
  }
  const report = buildReport(entries, pwned);

  onProgress("Checking secret rotation…");
  const sc = await crawl("secrets", api.listSecrets, encKey, pws);
  const secrets = [];
  for (const { row, key, path } of sc.items) {
    try {
      const meta = await decryptJSON(key, row.nameBlob);
      secrets.push({ id: row._id, ...meta, path, rot: rotationStatus(meta, row.createdAt) });
    } catch {
      /* skip */
    }
  }
  return { report, breachChecked, secrets, skipped: [...skipped, ...sc.skipped], warn, at: new Date() };
}
