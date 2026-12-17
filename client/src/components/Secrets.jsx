import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { encryptJSON, decryptJSON } from "../crypto.js";
import { createItemKey, getDek, addLock, removeLock, moveFields } from "../vault.js";
import { parseEnv, toEnv, guessType } from "../envfile.js";
import { rotationStatus } from "../security.js";
import Explorer, { MoveSelect } from "./Explorer.jsx";

export const TYPES = ["Environment variable", "API key", "Access token", "Database URL", "Private key / certificate", "Other"];
export const ENVS = ["Development", "Staging", "Production", "Shared"];
const ROTATE = [
  [0, "No reminder"],
  [30, "Every 30 days"],
  [60, "Every 60 days"],
  [90, "Every 90 days"],
  [180, "Every 180 days"],
  [365, "Every year"],
];

const EMPTY = { name: "", type: TYPES[0], environment: ENVS[0], value: "", notes: "", rotateDays: 0, lockPw: "" };
const AVATAR = { "Environment variable": "$", "API key": "⌘", "Access token": "◈", "Database URL": "▤", "Private key / certificate": "✦", Other: "•" };

// Secrets are organised like passwords: folders act as projects, and each secret is tagged
// with an environment (Development / Staging / Production / Shared).
export default function Secrets({ encKey }) {
  return (
    <Explorer kind="secrets" encKey={encKey}>
      {(ctx) => <View ctx={ctx} />}
    </Explorer>
  );
}

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function View({ ctx }) {
  const { key, folderId, run, ask } = ctx;
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState({});
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("All");
  const [note, setNote] = useState("");
  const [imp, setImp] = useState({ text: "", env: ENVS[0], rotateDays: 0 });
  const formRef = useRef(null);
  const nameRef = useRef(null);

  async function load() {
    const rows = await api.listSecrets(folderId);
    const out = [];
    for (const row of rows) {
      try {
        out.push({ ...row, ...(await decryptJSON(key, row.nameBlob)) });
      } catch {
        // Skip entries that fail to decrypt.
      }
    }
    setItems(out);
  }

  useEffect(() => {
    setOpen({});
    setEditing(null);
    setForm(EMPTY);
    setNote("");
    setFilter("All");
    run(load)();
  }, [folderId]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const forget = (id) => setOpen((cur) => { const next = { ...cur }; delete next[id]; return next; });
  const metaOf = (item, patch = {}) => ({
    name: item.name, type: item.type, environment: item.environment,
    rotateDays: item.rotateDays || 0, rotatedAt: item.rotatedAt || item.createdAt, ...patch,
  });

  async function reveal(item) {
    if (open[item._id]) return open[item._id];
    const dek = await getDek(ask, key, item, item.name);
    if (!dek) return null;
    const entry = { dek, data: await decryptJSON(dek, item.blob) };
    setOpen((cur) => ({ ...cur, [item._id]: entry }));
    return entry;
  }

  async function save(e) {
    e.preventDefault();
    setNote("");
    const name = form.name.trim();
    if (!name) throw new Error("Give the secret a name, e.g. STRIPE_API_KEY.");
    if (!form.value) throw new Error("Enter the secret's value.");
    if (items.some((i) => i.name === name && i.environment === form.environment && i._id !== editing?.id))
      throw new Error(`${name} already exists in ${form.environment} here. Edit it instead.`);

    const changed = !editing || editing.original !== form.value;
    const meta = {
      name, type: form.type, environment: form.environment, rotateDays: Number(form.rotateDays) || 0,
      rotatedAt: changed ? new Date().toISOString() : editing.rotatedAt,
    };
    const nameBlob = await encryptJSON(key, meta);
    const data = { value: form.value, notes: form.notes };

    if (editing) {
      await api.updateSecret(editing.id, { nameBlob, blob: await encryptJSON(editing.dek, data) });
      setOpen((cur) => ({ ...cur, [editing.id]: { dek: editing.dek, data } }));
    } else {
      const k = await createItemKey(key, form.lockPw);
      await api.addSecret({
        folder: folderId, nameBlob, blob: await encryptJSON(k.dek, data),
        keyBlob: k.keyBlob, locked: k.locked, lockSalt: k.lockSalt,
      });
    }
    setForm(EMPTY);
    setEditing(null);
    await load();
  }

  async function edit(item) {
    const entry = await reveal(item);
    if (!entry) return;
    setForm({
      ...EMPTY, name: item.name, type: item.type, environment: item.environment,
      rotateDays: item.rotateDays || 0, value: entry.data.value, notes: entry.data.notes || "",
    });
    setEditing({ id: item._id, dek: entry.dek, original: entry.data.value, rotatedAt: item.rotatedAt || item.createdAt });
    // The form is at the top of the page, so bring it into view.
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      nameRef.current?.focus({ preventScroll: true });
    });
  }

  async function copy(item, asLine) {
    const entry = await reveal(item);
    if (!entry) return;
    await navigator.clipboard.writeText(asLine ? toEnv([{ name: item.name, value: entry.data.value }]) : entry.data.value);
  }

  async function markRotated(item) {
    await api.updateSecret(item._id, { nameBlob: await encryptJSON(key, metaOf(item, { rotatedAt: new Date().toISOString() })) });
    await load();
  }

  async function setRotation(item, days) {
    await api.updateSecret(item._id, { nameBlob: await encryptJSON(key, metaOf(item, { rotateDays: Number(days) })) });
    await load();
  }

  async function toggleLock(item) {
    const fields = item.locked ? await removeLock(ask, key, item, item.name) : await addLock(ask, key, item, item.name);
    if (!fields) return;
    await api.updateSecret(item._id, fields);
    forget(item._id);
    await load();
  }

  async function move(item, destination) {
    const fields = await moveFields(ctx, item, destination);
    if (!fields) return;
    await api.updateSecret(item._id, fields);
    await load();
  }

  async function remove(item) {
    if (!confirm(`Delete ${item.name} (${item.environment}) permanently?`)) return;
    await api.deleteSecret(item._id);
    await load();
  }

  async function importEnv() {
    setNote("");
    const parsed = parseEnv(imp.text);
    if (parsed.length === 0) throw new Error("No KEY=value lines found.");
    const have = new Set(items.filter((i) => i.environment === imp.env).map((i) => i.name));
    const fresh = parsed.filter((p) => !have.has(p.name));
    const now = new Date().toISOString();
    const payload = [];
    for (const p of fresh) {
      const k = await createItemKey(key, null);
      payload.push({
        nameBlob: await encryptJSON(key, { name: p.name, type: guessType(p.name, p.value), environment: imp.env, rotateDays: Number(imp.rotateDays) || 0, rotatedAt: now }),
        blob: await encryptJSON(k.dek, { value: p.value, notes: "" }),
        keyBlob: k.keyBlob, locked: false, lockSalt: null,
      });
    }
    for (let i = 0; i < payload.length; i += 50) await api.addSecrets(folderId, payload.slice(i, i + 50));
    setImp({ ...imp, text: "" });
    const skipped = parsed.length - fresh.length;
    setNote(`Imported ${fresh.length} secret${fresh.length === 1 ? "" : "s"} into ${imp.env}` + (skipped ? `. Skipped ${skipped} that already exist.` : "."));
    await load();
  }

  async function exportEnv() {
    setNote("");
    const list = visible;
    const out = [];
    let locked = 0;
    for (const item of list) {
      if (item.locked) { locked++; continue; }
      const dek = await getDek(ask, key, item, item.name);
      out.push({ env: item.environment, name: item.name, value: (await decryptJSON(dek, item.blob)).value });
    }
    if (out.length === 0) throw new Error(locked ? "Every secret here has an extra lock, so none were exported." : "Nothing to export.");
    let text;
    let file;
    if (filter === "All") {
      text = ENVS.filter((e) => out.some((o) => o.env === e))
        .map((e) => `# ${e}\n${toEnv(out.filter((o) => o.env === e))}`).join("\n\n");
      file = "secrets.env";
    } else {
      text = toEnv(out);
      file = `.env.${filter.toLowerCase()}`;
    }
    download(file, text + "\n");
    setNote(`Exported ${out.length} secret${out.length === 1 ? "" : "s"} as ${file}. The file is plain text, so delete it when you're done.` + (locked ? ` ${locked} locked secret${locked === 1 ? " was" : "s were"} skipped.` : ""));
  }

  const visible = items.filter((i) => filter === "All" || i.environment === filter);
  const sorted = [...visible].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="passwords-layout">
      <div className="stack">
        <form ref={formRef} className="card password-form" onSubmit={run(save)}>
          <div className="section-heading">
            <div>
              <p className="eyebrow">{editing ? "UPDATE SECRET" : "NEW SECRET"}</p>
              <h2>{editing ? "Edit secret" : "Add a secret"}</h2>
            </div>
            <span className="form-mark" aria-hidden="true">{editing ? "↻" : "+"}</span>
          </div>

          <label>
            Name
            <input ref={nameRef} value={form.name} onChange={set("name")} placeholder="e.g. STRIPE_API_KEY" className="mono" autoComplete="off" spellCheck="false" required />
          </label>

          <div className="two-col">
            <label>
              Type
              <select value={form.type} onChange={set("type")}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label>
              Environment
              <select value={form.environment} onChange={set("environment")}>
                {ENVS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
          </div>

          <div className="form-divider"><span>SECRET VALUE</span><span className="divider-line" /></div>

          <label>
            Value
            <textarea rows="3" className="mono" value={form.value} onChange={set("value")} placeholder="Paste the key, token, URL or certificate" autoComplete="off" spellCheck="false" required />
          </label>

          <label>
            Notes <span className="optional-label">OPTIONAL</span>
            <textarea rows="2" value={form.notes} onChange={set("notes")} placeholder="Where it's used, who owns it, how to rotate it…" />
          </label>

          <label>
            Rotation reminder
            <select value={form.rotateDays} onChange={set("rotateDays")}>
              {ROTATE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <span className="field-hint">The reminder counts from the last time the value changed.</span>
          </label>

          {!editing && (
            <label>
              Extra password <span className="optional-label">OPTIONAL</span>
              <input type="password" value={form.lockPw} onChange={set("lockPw")} autoComplete="new-password" placeholder="Add an extra lock for this secret" />
            </label>
          )}

          <div className="form-actions">
            <button className="primary" type="submit"><span aria-hidden="true">⌁</span>{editing ? "Save changes" : "Encrypt and save"}</button>
            {editing && <button type="button" className="ghost" onClick={() => { setEditing(null); setForm(EMPTY); }}>Cancel</button>}
          </div>
        </form>

        <form className="card password-form" onSubmit={run(async (e) => { e.preventDefault(); await importEnv(); })}>
          <div className="section-heading">
            <div>
              <p className="eyebrow">BULK IMPORT</p>
              <h2>Import a .env file</h2>
            </div>
            <span className="form-mark" aria-hidden="true">↓</span>
          </div>
          <label>
            Environment
            <select value={imp.env} onChange={(e) => setImp({ ...imp, env: e.target.value })}>
              {ENVS.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label>
            Rotation reminder <span className="optional-label">OPTIONAL</span>
            <select value={imp.rotateDays} onChange={(e) => setImp({ ...imp, rotateDays: e.target.value })}>
              {ROTATE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>
            Choose a file or paste its contents
            <input type="file" onChange={async (e) => { const f = e.target.files[0]; if (f) setImp({ ...imp, text: await f.text() }); e.target.value = ""; }} />
          </label>
          <textarea rows="5" className="mono" value={imp.text} onChange={(e) => setImp({ ...imp, text: e.target.value })} placeholder={"DATABASE_URL=postgres://…\nAPI_KEY=…"} spellCheck="false" aria-label="Contents of a .env file" />
          <span className="field-hint">Parsed and encrypted here in your browser. Names that already exist in this folder and environment are skipped.</span>
          <div className="form-actions">
            <button className="primary" type="submit" disabled={!imp.text.trim()}>Encrypt and import</button>
          </div>
        </form>
      </div>

      <section className="password-list" aria-label="Saved secrets">
        <div className="list-heading">
          <div>
            <p className="eyebrow">DEVELOPER SECRETS</p>
            <h2>Saved secrets</h2>
          </div>
          <span className="item-count">{String(visible.length).padStart(2, "0")} {visible.length === 1 ? "ITEM" : "ITEMS"}</span>
        </div>

        <div className="toolbar">
          <div className="chips" role="tablist" aria-label="Filter by environment">
            {["All", ...ENVS].map((e) => (
              <button key={e} role="tab" aria-selected={filter === e} className={`chip ${filter === e ? "on" : ""}`} onClick={() => setFilter(e)}>{e}</button>
            ))}
          </div>
          <button className="ghost small" onClick={run(exportEnv)} disabled={visible.length === 0}>Export .env</button>
        </div>
        {note && <p className="notice" role="status">{note}</p>}

        {sorted.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">◇</span>
            <strong>{items.length ? `No ${filter} secrets here` : "No secrets here yet"}</strong>
            <p>Add one with the form, or import a .env file.</p>
          </div>
        ) : (
          <div className="password-items">
            {sorted.map((item) => {
              const entry = open[item._id];
              const rot = rotationStatus(item, item.createdAt);
              return (
                <article className="item password-item" key={item._id}>
                  <div className="password-item-top">
                    <div className="site-avatar" aria-hidden="true">{AVATAR[item.type] || "•"}</div>
                    <div className="item-main">
                      <strong className="site-name mono">
                        {item.name}
                        {item.locked && <span className="badge">Extra lock</span>}
                      </strong>
                      <span className="item-label">{item.type}</span>
                    </div>
                    <span className={`env-tag env-${item.environment.toLowerCase()}`}>{item.environment}</span>
                  </div>

                  <div className="credential-preview">
                    <div className="credential-line">
                      <span className="credential-key">VALUE</span>
                      {entry ? <code className="credential-value secret-value">{entry.data.value}</code> : <code className="credential-value masked-password">••••••••••••</code>}
                    </div>
                    {entry?.data.notes && <div className="credential-notes">{entry.data.notes}</div>}
                    <div className="credential-line">
                      <span className="credential-key">ROTATE</span>
                      <span className={`credential-value rot rot-${rot.state}`}>
                        {rot.state === "none" && `No reminder · value is ${rot.age}d old`}
                        {rot.state === "ok" && `Due in ${rot.left} days`}
                        {rot.state === "soon" && `Due in ${rot.left} day${rot.left === 1 ? "" : "s"}`}
                        {rot.state === "overdue" && `Overdue by ${-rot.left} day${rot.left === -1 ? "" : "s"}`}
                      </span>
                    </div>
                  </div>

                  <div className="item-actions">
                    <button className="ghost small" onClick={run(() => (entry ? forget(item._id) : reveal(item)))}>{entry ? "Hide" : "Reveal"}</button>
                    <button className="ghost small" onClick={run(() => copy(item, false))}>Copy value</button>
                    <button className="ghost small" onClick={run(() => copy(item, true))}>Copy KEY=value</button>
                    <button className="ghost small" onClick={run(() => edit(item))}>Edit</button>
                    <select className="move" value={item.rotateDays || 0} onChange={(e) => run(setRotation)(item, e.target.value)} aria-label={`Rotation reminder for ${item.name}`}>
                      {ROTATE.map(([v, l]) => <option key={v} value={v}>{v ? `Rotate ${l.toLowerCase()}` : "No rotation reminder"}</option>)}
                    </select>
                    <button className="ghost small" onClick={run(() => markRotated(item))}>Mark rotated</button>
                    <button className="ghost small" onClick={run(() => toggleLock(item))}>{item.locked ? "Remove lock" : "Add lock"}</button>
                    <MoveSelect ctx={ctx} onMove={(d) => run(move)(item, d)} />
                    <button className="danger small" onClick={run(() => remove(item))}>Delete</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </section>
  );
}
