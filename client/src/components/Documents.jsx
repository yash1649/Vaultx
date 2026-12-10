import { useEffect, useState } from "react";
import { api } from "../api.js";
import {
  encryptJSON,
  decryptJSON,
  encryptFile,
  decryptFile,
} from "../crypto.js";
import {
  createItemKey,
  getDek,
  addLock,
  removeLock,
  moveFields,
} from "../vault.js";
import Explorer, { MoveSelect } from "./Explorer.jsx";

const fmt = (size) =>
  size > 1048576
    ? `${(size / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;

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

    for (const row of rows) {
      try {
        out.push({
          ...row,
          ...(await decryptJSON(key, row.nameBlob)),
        });
      } catch {
        // Skip files that fail to decrypt.
      }
    }

    setDocs(out);
  }

  useEffect(() => {
    run(load)();
  }, [folderId]);

  async function upload(event) {
    const file = event.target.files[0];
    event.target.value = "";

    if (!file) return;

    setBusy(true);
    setError("");

    try {
      const itemKey = await createItemKey(key, lockPw);
      const form = new FormData();

      form.append("folder", folderId || "");
      form.append(
        "nameBlob",
        await encryptJSON(key, {
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
        }),
      );
      form.append("keyBlob", itemKey.keyBlob);
      form.append("locked", String(itemKey.locked));

      if (itemKey.lockSalt) {
        form.append("lockSalt", itemKey.lockSalt);
      }

      form.append(
        "file",
        await encryptFile(itemKey.dek, file),
        "encrypted.bin",
      );

      await api.uploadDocument(form);
      setLockPw("");
      await load();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function download(doc) {
    const dek = await getDek(ask, key, doc, doc.name);
    if (!dek) return;

    const plain = await decryptFile(
      dek,
      await api.downloadDocument(doc._id),
    );

    const url = URL.createObjectURL(
      new Blob([plain], { type: doc.mimeType }),
    );
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: doc.name,
    });

    link.click();
    URL.revokeObjectURL(url);
  }

  async function toggleLock(doc) {
    const fields = doc.locked
      ? await removeLock(ask, key, doc, doc.name)
      : await addLock(ask, key, doc, doc.name);

    if (!fields) return;

    await api.updateDocument(doc._id, fields);
    await load();
  }

  async function move(doc, destination) {
    const fields = await moveFields(ctx, doc, destination);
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
    <section className="documents-layout">
      <section className="card upload-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">PRIVATE FILE STORAGE</p>
            <h2>Add a document</h2>
          </div>
          <span className="form-mark" aria-hidden="true">
            ↥
          </span>
        </div>

        <p className="upload-description">
          Files are encrypted on this device before they’re uploaded.
          Maximum size: <strong>15 MB</strong> per file.
        </p>

        <label className="document-lock-label">
          Extra password <span className="optional-label">OPTIONAL</span>
          <input
            type="password"
            value={lockPw}
            onChange={(event) => setLockPw(event.target.value)}
            autoComplete="new-password"
            placeholder="Add an extra lock for this file"
            disabled={busy}
          />
          <span className="field-hint">
            Applies to the next file you upload.
          </span>
        </label>

        <label className={`drop document-drop ${busy ? "is-busy" : ""}`}>
          <span className="drop-icon" aria-hidden="true">
            {busy ? "…" : "↑"}
          </span>
          <span className="drop-title">
            {busy ? "Encrypting and uploading…" : "Choose a file"}
          </span>
          <span className="drop-subtitle">
            {busy ? "Keep this page open while it finishes." : "Select a file from your device"}
          </span>
          <input
            type="file"
            onChange={run(upload)}
            disabled={busy}
            hidden
          />
        </label>

        <div className="upload-footnote">
          <span className="status-dot" />
          <span>ENCRYPTED BEFORE UPLOAD</span>
        </div>
      </section>

      <section className="documents-list" aria-label="Saved documents">
        <div className="list-heading">
          <div>
            <p className="eyebrow">SECURE STORAGE</p>
            <h2>Documents</h2>
          </div>
          <span className="item-count">
            {String(docs.length).padStart(2, "0")}{" "}
            {docs.length === 1 ? "FILE" : "FILES"}
          </span>
        </div>

        {docs.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">
              ◇
            </span>
            <strong>No documents here yet</strong>
            <p>Choose a file above to add an encrypted document.</p>
          </div>
        ) : (
          <div className="document-items">
            {docs.map((doc) => (
              <article className="item document-item" key={doc._id}>
                <div className="document-item-top">
                  <div className="document-icon" aria-hidden="true">
                    ▤
                  </div>

                  <div className="item-main">
                    <strong className="document-name">
                      {doc.name}
                      {doc.locked && (
                        <span className="badge">Extra lock</span>
                      )}
                    </strong>
                    <span className="document-meta">
                      {fmt(doc.size)}
                      <span className="meta-separator">·</span>
                      Added{" "}
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="document-actions">
                  <button
                    className="primary small"
                    onClick={run(() => download(doc))}
                  >
                    Decrypt and download
                  </button>

                  <button
                    className="ghost small"
                    onClick={run(() => toggleLock(doc))}
                  >
                    {doc.locked ? "Remove lock" : "Add lock"}
                  </button>

                  <MoveSelect
                    ctx={ctx}
                    onMove={(destination) =>
                      run(move)(doc, destination)
                    }
                  />

                  <button
                    className="danger small"
                    onClick={run(() => remove(doc))}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
