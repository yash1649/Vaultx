import { useEffect, useState } from "react";
import { api } from "../api.js";
import { encryptJSON, decryptJSON } from "../crypto.js";
import { createItemKey, getDek, addLock, removeLock, moveFields } from "../vault.js";
import Explorer, { MoveSelect } from "./Explorer.jsx";

export const SITES = [
  "Google", "Gmail", "YouTube", "Facebook", "Instagram", "WhatsApp", "X (Twitter)", "LinkedIn",
  "GitHub", "Microsoft", "Apple", "Amazon", "Netflix", "Spotify", "Reddit", "Discord",
  "PayPal", "Dropbox", "Snapchat", "Telegram",
];
const OTHER = "__other";
const EMPTY = { site: "", customSite: "", label: "", username: "", password: "", notes: "", lockPw: "" };

export default function Passwords({ encKey }) {
  return (
    <Explorer kind="passwords" encKey={encKey}>
      {(ctx) => <View ctx={ctx} />}
    </Explorer>
  );
}

function View({ ctx }) {
  const { key, folderId, run, ask } = ctx;
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState({}); // id -> { dek, data } for entries that are currently shown
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null); // { id, dek }

  async function load() {
    const rows = await api.listPasswords(folderId);
    const out = [];
    for (const r of rows) {
      try {
        out.push({ ...r, ...(await decryptJSON(key, r.nameBlob)) }); // adds site, label
      } catch {
        /* skip entries that fail to decrypt */
      }
    }
    setItems(out);
  }
  useEffect(() => {
    setOpen({});
    setEditing(null);
    setForm(EMPTY);
    run(load)();
  }, [folderId]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const forget = (id) => setOpen((o) => { const n = { ...o }; delete n[id]; return n; });

  // Decrypt an entry's details (asks for its extra password if it has one).
  async function reveal(item) {
    if (open[item._id]) return open[item._id];
    const dek = await getDek(ask, key, item, item.site);
    if (!dek) return null;
    const entry = { dek, data: await decryptJSON(dek, item.blob) };
    setOpen((o) => ({ ...o, [item._id]: entry }));
    return entry;
  }

  async function save(e) {
    e.preventDefault();
    const site = form.site === OTHER ? form.customSite.trim() : form.site;
    if (!site) throw new Error("Choose a website, or pick Others and type its name.");
    const nameBlob = await encryptJSON(key, { site, label: form.label.trim() });
    const data = { username: form.username, password: form.password, notes: form.notes };
    if (editing) {
      await api.updatePassword(editing.id, { nameBlob, blob: await encryptJSON(editing.dek, data) });
      setOpen((o) => ({ ...o, [editing.id]: { dek: editing.dek, data } }));
    } else {
      const k = await createItemKey(key, form.lockPw);
      await api.addPassword({
        folder: folderId,
        nameBlob,
        blob: await encryptJSON(k.dek, data),
        keyBlob: k.keyBlob,
        locked: k.locked,
        lockSalt: k.lockSalt,
      });
    }
    setForm(EMPTY);
    setEditing(null);
    await load();
  }

  async function edit(item) {
    const entry = await reveal(item);
    if (!entry) return;
    const known = SITES.includes(item.site);
    setForm({ ...EMPTY, ...entry.data, site: known ? item.site : OTHER, customSite: known ? "" : item.site, label: item.label || "" });
    setEditing({ id: item._id, dek: entry.dek });
  }

  async function copy(item) {
    const entry = await reveal(item);
    if (entry) await navigator.clipboard.writeText(entry.data.password);
  }

  async function toggleLock(item) {
    const fields = item.locked ? await removeLock(ask, key, item, item.site) : await addLock(ask, key, item, item.site);
    if (!fields) return;
    await api.updatePassword(item._id, fields);
    forget(item._id);
    await load();
  }

  async function move(item, dest) {
    const fields = await moveFields(ctx, item, dest);
    if (!fields) return;
    await api.updatePassword(item._id, fields);
    await load();
  }

  async function remove(item) {
    if (!confirm(`Delete the entry for ${item.site} permanently?`)) return;
    await api.deletePassword(item._id);
    await load();
  }

  return (
    <section className="grid">
      <form className="card" onSubmit={run(save)}>
        <h2>{editing ? "Edit entry" : "Add a password"}</h2>
        <label>Website
          <select value={form.site} onChange={set("site")} required>
            <option value="" disabled>Choose a website…</option>
            {SITES.map((s) => <option key={s} value={s}>{s}</option>)}
            <option value={OTHER}>Others (type the name)</option>
          </select>
        </label>
        {form.site === OTHER && (
          <label>Website name
            <input value={form.customSite} onChange={set("customSite")} placeholder="e.g. My college portal" required />
          </label>
        )}
        <label>Label (optional)<input value={form.label} onChange={set("label")} placeholder="e.g. Work account" /></label>
        <label>Username<input value={form.username} onChange={set("username")} autoComplete="off" /></label>
        <label>Password<input value={form.password} onChange={set("password")} required autoComplete="off" /></label>
        <label>Notes<textarea rows="3" value={form.notes} onChange={set("notes")} /></label>
        {!editing && (
          <label>Extra password for this entry (optional)
            <input type="password" value={form.lockPw} onChange={set("lockPw")} autoComplete="new-password" />
          </label>
        )}
        <div className="row">
          <button className="primary">{editing ? "Save changes" : "Encrypt and save"}</button>
          {editing && <button type="button" className="ghost" onClick={() => { setEditing(null); setForm(EMPTY); }}>Cancel</button>}
        </div>
      </form>

      <div className="list">
        <h2>Passwords in this folder</h2>
        {items.length === 0 && <p className="empty">Nothing here yet. Add a password on the left.</p>}
        {items.map((it) => {
          const o = open[it._id];
          return (
            <article className="item" key={it._id}>
              <div className="item-main">
                <strong>{it.site}{it.locked && <span className="badge">Locked</span>}</strong>
                {it.label && <span>{it.label}</span>}
                {o ? (
                  <>
                    <span>{o.data.username || "No username"}</span>
                    <code>{o.data.password}</code>
                    {o.data.notes && <small>{o.data.notes}</small>}
                  </>
                ) : (
                  <code>••••••••••</code>
                )}
              </div>
              <div className="row">
                <button className="ghost" onClick={run(() => (o ? forget(it._id) : reveal(it)))}>{o ? "Hide" : "Show"}</button>
                <button className="ghost" onClick={run(() => copy(it))}>Copy</button>
                <button className="ghost" onClick={run(() => edit(it))}>Edit</button>
                <button className="ghost" onClick={run(() => toggleLock(it))}>{it.locked ? "Remove lock" : "Add lock"}</button>
                <MoveSelect ctx={ctx} onMove={(dest) => run(move)(it, dest)} />
                <button className="danger" onClick={run(() => remove(it))}>Delete</button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
