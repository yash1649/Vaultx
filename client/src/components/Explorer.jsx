import { useEffect, useState } from "react";
import { api } from "../api.js";
import { encryptJSON, decryptJSON } from "../crypto.js";
import { createItemKey, getDek, addLock, removeLock } from "../vault.js";
import { useAsk } from "./Ask.jsx";

// Folder browser shared by the Passwords and Documents tabs.
// Renders breadcrumbs + subfolders, then calls children(ctx) to draw the items in the current folder.
export default function Explorer({ kind, encKey, children }) {
  const [ask, askModal] = useAsk();
  // path[0] is the root ("Home"), whose key is the master key. Opening a folder pushes its key.
  const [path, setPath] = useState([{ id: null, name: "Home", key: encKey }]);
  const [folders, setFolders] = useState([]);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [lockPw, setLockPw] = useState("");
  const here = path[path.length - 1];

  const run = (fn) => async (...args) => {
    setError("");
    try {
      await fn(...args);
    } catch (e) {
      setError(e.message || "Something went wrong.");
    }
  };

  async function load() {
    const rows = await api.listFolders(kind, here.id);
    const out = [];
    for (const r of rows) {
      try {
        out.push({ ...r, name: (await decryptJSON(here.key, r.nameBlob)).name });
      } catch {
        /* skip folders that fail to decrypt */
      }
    }
    setFolders(out);
  }
  useEffect(() => { run(load)(); }, [here.id]);

  async function openFolder(f) {
    const key = await getDek(ask, here.key, f, f.name);
    if (key) setPath([...path, { id: f._id, name: f.name, key }]);
  }

  async function createFolder(e) {
    e.preventDefault();
    const k = await createItemKey(here.key, lockPw);
    await api.createFolder({
      kind,
      parent: here.id,
      nameBlob: await encryptJSON(here.key, { name: name.trim() }),
      keyBlob: k.keyBlob,
      locked: k.locked,
      lockSalt: k.lockSalt,
    });
    setName("");
    setLockPw("");
    await load();
  }

  async function toggleLock(f) {
    const fields = f.locked ? await removeLock(ask, here.key, f, f.name) : await addLock(ask, here.key, f, f.name);
    if (!fields) return;
    await api.updateFolder(f._id, fields);
    await load();
  }

  async function removeFolder(f) {
    if (!confirm(`Delete the folder “${f.name}”? It must be empty.`)) return;
    await api.deleteFolder(f._id);
    await load();
  }

  const ctx = {
    kind,
    folderId: here.id,
    key: here.key, // key for everything directly inside this folder
    ask,
    run,
    setError,
    // where an item can be moved from here: the parent, or a subfolder
    destinations: [
      ...(path.length > 1 ? [{ value: "up", label: "Parent folder" }] : []),
      ...folders.map((f) => ({ value: f._id, label: f.name })),
    ],
    async resolveDest(value) {
      if (value === "up") {
        const p = path[path.length - 2];
        return { id: p.id, key: p.key };
      }
      const f = folders.find((x) => x._id === value);
      const key = await getDek(ask, here.key, f, f.name);
      return key && { id: f._id, key };
    },
  };

  return (
    <>
      {askModal}
      <section className="explorer card">
        <nav className="crumbs" aria-label="Folder path">
          {path.map((p, i) => (
            <span key={i}>
              {i > 0 && <span className="sep"> / </span>}
              <button className="link" disabled={i === path.length - 1} onClick={() => setPath(path.slice(0, i + 1))}>
                {p.name}
              </button>
            </span>
          ))}
        </nav>

        <div className="folders">
          {folders.length === 0 && <p className="empty">No folders here yet.</p>}
          {folders.map((f) => (
            <div className="folder" key={f._id}>
              <button className="folder-open" onClick={run(() => openFolder(f))}>
                {f.name}
                {f.locked && <span className="badge">Locked</span>}
              </button>
              <button className="ghost small" onClick={run(() => toggleLock(f))}>{f.locked ? "Remove lock" : "Add lock"}</button>
              <button className="danger small" onClick={run(() => removeFolder(f))}>Delete</button>
            </div>
          ))}
        </div>

        <form className="inline" onSubmit={run(createFolder)}>
          <input placeholder="New folder name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input type="password" placeholder="Extra password (optional)" value={lockPw} onChange={(e) => setLockPw(e.target.value)} autoComplete="new-password" />
          <button className="primary">Create folder</button>
        </form>
      </section>

      {error && <p className="error">{error}</p>}
      {children(ctx)}
    </>
  );
}

export function MoveSelect({ ctx, onMove }) {
  if (ctx.destinations.length === 0) return null;
  return (
    <select className="move" value="" onChange={(e) => onMove(e.target.value)} aria-label="Move to folder">
      <option value="" disabled>Move to…</option>
      {ctx.destinations.map((d) => (
        <option key={d.value} value={d.value}>{d.label}</option>
      ))}
    </select>
  );
}
