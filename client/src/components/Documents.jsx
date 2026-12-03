import { useEffect, useState } from "react";
import { api } from "../api.js";
import { encryptJSON, decryptJSON, encryptFile, decryptFile } from "../crypto.js";
import { createItemKey, getDek, addLock, removeLock, moveFields } from "../vault.js";
import Explorer, { MoveSelect } from "./Explorer.jsx";

const fmt = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

export default function Documents({ encKey }) {
  return (
    <Explorer kind="documents" encKey={encKey}>
      {(ctx) => <View ctx={ctx} />}
    </Explorer>
  );
}

function View({ ctx }) {
  const { key, folderId, run, ask, setError } = ctx;
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [lockPw, setLockPw] = useState("");

  async function load() {
    const rows = await api.listDocuments(folderId);
    const out = [];
    for (const r of rows) {
      try {
        out.push({ ...r, ...(await decryptJSON(key, r.nameBlob)) }); // adds name, mimeType, size
      } catch {
        /* skip files that fail to decrypt */
      }
    }
    setDocs(out);
  }
  useEffect(() => { run(load)(); }, [folderId]);

  async function upload(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const k = await createItemKey(key, lockPw); // each file gets its own random key
      const form = new FormData();
      form.append("folder", folderId || "");
      form.append("nameBlob", await encryptJSON(key, { name: file.name, mimeType: file.type || "application/octet-stream", size: file.size }));
      form.append("keyBlob", k.keyBlob);
      form.append("locked", String(k.locked));
      if (k.lockSalt) form.append("lockSalt", k.lockSalt);
      form.append("file", await encryptFile(k.dek, file), "encrypted.bin");
      await api.uploadDocument(form);
      setLockPw("");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function download(doc) {
    const dek = await getDek(ask, key, doc, doc.name);
    if (!dek) return;
    const plain = await decryptFile(dek, await api.downloadDocument(doc._id));
    const url = URL.createObjectURL(new Blob([plain], { type: doc.mimeType }));
    const a = Object.assign(document.createElement("a"), { href: url, download: doc.name });
    a.click();
    URL.revokeObjectURL(url);
  }

  async function toggleLock(doc) {
    const fields = doc.locked ? await removeLock(ask, key, doc, doc.name) : await addLock(ask, key, doc, doc.name);
    if (!fields) return;
    await api.updateDocument(doc._id, fields);
    await load();
  }

  async function move(doc, dest) {
    const fields = await moveFields(ctx, doc, dest);
    if (!fields) return;
    await api.updateDocument(doc._id, fields);
    await load();
  }

  async function remove(doc) {
    if (!confirm(`Delete “${doc.name}” permanently?`)) return;
    await api.deleteDocument(doc._id);
    await load();
  }

  return (
    <section className="single">
      <div className="card">
        <h2>Add a document</h2>
        <p className="hint">Files are encrypted on this device, then uploaded. Maximum 15 MB each.</p>
        <label>Extra password for the next file (optional)
          <input type="password" value={lockPw} onChange={(e) => setLockPw(e.target.value)} autoComplete="new-password" />
        </label>
        <label className="drop">
          {busy ? "Encrypting and uploading…" : "Choose a file to encrypt"}
          <input type="file" onChange={upload} disabled={busy} hidden />
        </label>
      </div>

      <div className="list">
        <h2>Documents in this folder</h2>
        {docs.length === 0 && <p className="empty">No documents here yet. Choose a file above to add one.</p>}
        {docs.map((d) => (
          <article className="item" key={d._id}>
            <div className="item-main">
              <strong>{d.name}{d.locked && <span className="badge">Locked</span>}</strong>
              <span>{fmt(d.size)} · added {new Date(d.createdAt).toLocaleDateString()}</span>
            </div>
            <div className="row">
              <button className="ghost" onClick={run(() => download(d))}>Decrypt and download</button>
              <button className="ghost" onClick={run(() => toggleLock(d))}>{d.locked ? "Remove lock" : "Add lock"}</button>
              <MoveSelect ctx={ctx} onMove={(dest) => run(move)(d, dest)} />
              <button className="danger" onClick={run(() => remove(d))}>Delete</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
