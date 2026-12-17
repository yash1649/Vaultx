import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { encryptJSON, decryptJSON } from "../crypto.js";
import {
  createItemKey,
  getDek,
  addLock,
  removeLock,
  moveFields,
} from "../vault.js";
import Explorer, { MoveSelect } from "./Explorer.jsx";

export const SITES = [
  "Google",
  "Gmail",
  "YouTube",
  "Facebook",
  "Instagram",
  "WhatsApp",
  "X (Twitter)",
  "LinkedIn",
  "GitHub",
  "Microsoft",
  "Apple",
  "Amazon",
  "Netflix",
  "Spotify",
  "Reddit",
  "Discord",
  "PayPal",
  "Dropbox",
  "Snapchat",
  "Telegram",
];

const OTHER = "__other";

const EMPTY = {
  site: "",
  customSite: "",
  label: "",
  url: "",
  username: "",
  password: "",
  notes: "",
  lockPw: "",
};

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
  const [open, setOpen] = useState({});
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const formRef = useRef(null);
  const [showPassword, setShowPassword] = useState(false);

  async function load() {
    const rows = await api.listPasswords(folderId);
    const out = [];

    for (const row of rows) {
      try {
        out.push({
          ...row,
          ...(await decryptJSON(key, row.nameBlob)),
        });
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
    setShowPassword(false);
    run(load)();
  }, [folderId]);

  const set = (field) => (event) => {
    setForm({ ...form, [field]: event.target.value });
  };

  const forget = (id) => {
    setOpen((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  async function reveal(item) {
    if (open[item._id]) return open[item._id];

    const dek = await getDek(ask, key, item, item.site);
    if (!dek) return null;

    const entry = {
      dek,
      data: await decryptJSON(dek, item.blob),
    };

    setOpen((current) => ({ ...current, [item._id]: entry }));
    return entry;
  }

  async function save(event) {
    event.preventDefault();

    const site =
      form.site === OTHER ? form.customSite.trim() : form.site;

    if (!site) {
      throw new Error("Choose a website, or pick Others and type its name.");
    }

    // Optional website address, used by the browser extension to fill this login on the right site.
    let url = "";
    if (form.url.trim()) {
      try {
        const raw = form.url.trim();
        url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw).origin;
      } catch {
        throw new Error("That website address doesn't look right. Try something like https://github.com");
      }
    }

    const nameBlob = await encryptJSON(key, {
      site,
      label: form.label.trim(),
      url,
    });

    const data = {
      username: form.username,
      password: form.password,
      notes: form.notes,
    };

    if (editing) {
      await api.updatePassword(editing.id, {
        nameBlob,
        blob: await encryptJSON(editing.dek, data),
      });

      setOpen((current) => ({
        ...current,
        [editing.id]: { dek: editing.dek, data },
      }));
    } else {
      const itemKey = await createItemKey(key, form.lockPw);

      await api.addPassword({
        folder: folderId,
        nameBlob,
        blob: await encryptJSON(itemKey.dek, data),
        keyBlob: itemKey.keyBlob,
        locked: itemKey.locked,
        lockSalt: itemKey.lockSalt,
      });
    }

    setForm(EMPTY);
    setEditing(null);
    setShowPassword(false);
    await load();
  }

  async function edit(item) {
    const entry = await reveal(item);
    if (!entry) return;

    const knownSite = SITES.includes(item.site);

    setForm({
      ...EMPTY,
      ...entry.data,
      site: knownSite ? item.site : OTHER,
      customSite: knownSite ? "" : item.site,
      label: item.label || "",
      url: item.url || "",
    });

    setEditing({ id: item._id, dek: entry.dek });
    setShowPassword(false);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function copy(item) {
    const entry = await reveal(item);
    if (entry) {
      await navigator.clipboard.writeText(entry.data.password);
    }
  }

  async function toggleLock(item) {
    const fields = item.locked
      ? await removeLock(ask, key, item, item.site)
      : await addLock(ask, key, item, item.site);

    if (!fields) return;

    await api.updatePassword(item._id, fields);
    forget(item._id);
    await load();
  }

  async function move(item, destination) {
    const fields = await moveFields(ctx, item, destination);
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
    <section className="passwords-layout">
      <form ref={formRef} className="card password-form" onSubmit={run(save)}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">
              {editing ? "UPDATE CREDENTIAL" : "NEW CREDENTIAL"}
            </p>
            <h2>{editing ? "Edit password" : "Add a password"}</h2>
          </div>
          <span className="form-mark" aria-hidden="true">
            {editing ? "↻" : "+"}
          </span>
        </div>

        <label>
          Website
          <select value={form.site} onChange={set("site")} required>
            <option value="" disabled>
              Choose a website…
            </option>
            {SITES.map((site) => (
              <option key={site} value={site}>
                {site}
              </option>
            ))}
            <option value={OTHER}>Other — enter a name</option>
          </select>
        </label>

        {form.site === OTHER && (
          <label>
            Website name
            <input
              value={form.customSite}
              onChange={set("customSite")}
              placeholder="e.g. My college portal"
              required
            />
          </label>
        )}

        <label>
          Website address <span className="optional-label">OPTIONAL</span>
          <input
            value={form.url}
            onChange={set("url")}
            placeholder="https://github.com"
            inputMode="url"
            autoComplete="off"
            spellCheck="false"
          />
          <span className="field-hint">Lets the VaultX browser extension fill this login on the right site.</span>
        </label>

        <label>
          Label <span className="optional-label">OPTIONAL</span>
          <input
            value={form.label}
            onChange={set("label")}
            placeholder="e.g. Work account"
          />
        </label>

        <div className="form-divider">
          <span>LOGIN DETAILS</span>
          <span className="divider-line" />
        </div>

        <label>
          Username
          <input
            value={form.username}
            onChange={set("username")}
            autoComplete="off"
            placeholder="Username or email"
          />
        </label>

        <label>
          Password
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type={showPassword ? "text" : "password"}
              className="no-native-reveal"
              value={form.password}
              onChange={set("password")}
              required
              autoComplete="new-password"
              placeholder="Enter password"
              style={{ flex: 1, minWidth: 0 }}
            />
            <button
              type="button"
              className="ghost small"
              onClick={() => setShowPassword((current) => !current)}
              aria-pressed={showPassword}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </label>

        <label>
          Notes <span className="optional-label">OPTIONAL</span>
          <textarea
            rows="3"
            value={form.notes}
            onChange={set("notes")}
            placeholder="Add a private note…"
          />
        </label>

        {!editing && (
          <label>
            Extra password
            <span className="optional-label">OPTIONAL</span>
            <input
              type="password"
              value={form.lockPw}
              onChange={set("lockPw")}
              autoComplete="new-password"
              placeholder="Add an extra lock for this entry"
            />
            <span className="field-hint">
              This password will be required to reveal the entry.
            </span>
          </label>
        )}

        <div className="form-actions">
          <button className="primary" type="submit">
            <span aria-hidden="true">⌁</span>
            {editing ? "Save changes" : "Encrypt and save"}
          </button>

          {editing && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setEditing(null);
                setForm(EMPTY);
                setShowPassword(false);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <section className="password-list" aria-label="Saved passwords">
        <div className="list-heading">
          <div>
            <p className="eyebrow">SECURE STORAGE</p>
            <h2>Saved passwords</h2>
          </div>
          <span className="item-count">
            {String(items.length).padStart(2, "0")}{" "}
            {items.length === 1 ? "ITEM" : "ITEMS"}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">
              ◇
            </span>
            <strong>No passwords here yet</strong>
            <p>Add a credential using the form to get started.</p>
          </div>
        ) : (
          <div className="password-items">
            {items.map((item) => {
              const entry = open[item._id];

              return (
                <article className="item password-item" key={item._id}>
                  <div className="password-item-top">
                    <div className="site-avatar" aria-hidden="true">
                      {item.site.slice(0, 1).toUpperCase()}
                    </div>

                    <div className="item-main">
                      <strong className="site-name">
                        {item.site}
                        {item.locked && (
                          <span className="badge">Extra lock</span>
                        )}
                      </strong>

                      {item.label && (
                        <span className="item-label">{item.label}</span>
                      )}
                    </div>

                    <span className="entry-state">
                      <span className="status-dot" />
                      {entry ? "REVEALED" : "ENCRYPTED"}
                    </span>
                  </div>

                  <div className="credential-preview">
                    {entry ? (
                      <>
                        <div className="credential-line">
                          <span className="credential-key">USER</span>
                          <span className="credential-value">
                            {entry.data.username || "No username"}
                          </span>
                        </div>

                        <div className="credential-line">
                          <span className="credential-key">PASS</span>
                          <code className="credential-value">
                            {entry.data.password}
                          </code>
                        </div>

                        {entry.data.notes && (
                          <div className="credential-notes">
                            {entry.data.notes}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="credential-line">
                        <span className="credential-key">PASS</span>
                        <code className="credential-value masked-password">
                          ••••••••••••
                        </code>
                      </div>
                    )}
                  </div>

                  <div className="item-actions">
                    <button
                      className="ghost small"
                      onClick={run(() =>
                        entry ? forget(item._id) : reveal(item)
                      )}
                    >
                      {entry ? "Hide" : "Reveal"}
                    </button>

                    <button
                      className="ghost small"
                      onClick={run(() => copy(item))}
                    >
                      Copy
                    </button>

                    <button
                      className="ghost small"
                      onClick={run(() => edit(item))}
                    >
                      Edit
                    </button>

                    <button
                      className="ghost small"
                      onClick={run(() => toggleLock(item))}
                    >
                      {item.locked ? "Remove lock" : "Add lock"}
                    </button>

                    <MoveSelect
                      ctx={ctx}
                      onMove={(destination) =>
                        run(move)(item, destination)
                      }
                    />

                    <button
                      className="danger small"
                      onClick={run(() => remove(item))}
                    >
                      Delete
                    </button>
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
