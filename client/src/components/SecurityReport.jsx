import { useEffect, useRef, useState } from "react";
import { OLD_AFTER_DAYS } from "../security.js";
import { scanVault } from "../scan.js";
import { useAsk } from "./Ask.jsx";

const FILTERS = [["all", "All issues"], ["breached", "Breached"], ["weak", "Weak"], ["reused", "Reused"], ["old", "Old"]];

function verdict(score) {
  if (score >= 90) return ["Excellent", "ok"];
  if (score >= 75) return ["Good", "ok"];
  if (score >= 50) return ["Needs work", "warn"];
  return ["At risk", "bad"];
}

export default function SecurityReport({ encKey }) {
  const [ask, askModal] = useAsk();
  const [useHibp, setUseHibp] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [warn, setWarn] = useState("");
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState("all");
  const [unlockMsg, setUnlockMsg] = useState("");
  const pws = useRef({}); // extra passwords typed during this visit; kept in memory only
  const cache = useRef(new Map()); // SHA-1 hash -> breach count

  useEffect(() => () => { pws.current = {}; cache.current = new Map(); }, []);

  async function scan() {
    setBusy(true);
    setError("");
    setWarn("");
    try {
      const res = await scanVault({ encKey, pws: pws.current, useHibp, cache: cache.current, onProgress: setProgress });
      setWarn(res.warn);
      setResult(res);
      return res;
    } catch (e) {
      setError(e.message || "The scan failed.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  async function include(item) {
    setUnlockMsg("");
    const pw = await ask(`Extra password for “${item.name}”`);
    if (!pw) return;
    pws.current[item.id] = pw;
    const res = await scan();
    if (!res) return;
    const still = res.skipped.find((x) => x.id === item.id);
    if (still && still.reason === "wrong") setUnlockMsg(`That wasn't the right extra password for “${item.name}”.`);
    else if (!still) {
      const more = res.skipped.filter((x) => x.path.startsWith(item.type === "folder" ? `${item.path} /` : "\u0000") || (item.type === "folder" && x.path === item.path)).length;
      setUnlockMsg(`“${item.name}” is now included.` + (more ? ` It holds ${more} more locked item${more === 1 ? "" : "s"} that need their own extra password.` : ""));
    }
  }

  const r = result?.report;
  const flagged = r ? r.rows.filter((x) => x.flags.breached || x.flags.weak || x.flags.reused || x.flags.old).sort((a, b) => a.health - b.health) : [];
  const shown = flagged.filter((x) => filter === "all" || x.flags[filter]);
  const dueSecrets = result ? result.secrets.filter((s) => s.rot.state === "overdue" || s.rot.state === "soon").sort((a, b) => a.rot.left - b.rot.left) : [];

  return (
    <div className="report">
      {askModal}
      <section className="card scan-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">VAULT HEALTH CHECK</p>
            <h2>Security report</h2>
          </div>
          <span className="form-mark" aria-hidden="true">◎</span>
        </div>
        <p className="muted-text">
          Your passwords are decrypted here in the browser and checked for weakness, reuse and age. To find breached passwords, only the first
          5 characters of each password's SHA-1 hash are sent to Have I Been Pwned, which can't tell which password you meant.
          Nothing is sent to the VaultX server.
        </p>
        <label className="check">
          <input type="checkbox" checked={useHibp} onChange={(e) => setUseHibp(e.target.checked)} disabled={busy} />
          Check passwords against known data breaches
        </label>
        <div className="form-actions">
          <button className="primary" onClick={scan} disabled={busy}>{busy ? progress || "Scanning…" : result ? "Run scan again" : "Run security scan"}</button>
          {result && !busy && <span className="muted-text">Last scan {result.at.toLocaleTimeString()}</span>}
        </div>
        {error && <p className="error">{error}</p>}
        {warn && <p className="notice" role="status">{warn}</p>}
      </section>

      {result && r && (
        <>
          <section className="report-top">
            <div className="card score-card">
              <p className="eyebrow">SECURITY SCORE (HIGHER IS BETTER)</p>
              {r.score == null ? (
                <p className="muted-text">No passwords were scanned yet.</p>
              ) : (
                <>
                  <div className="score-row">
                    <span className="score-num">{r.score}<span className="score-of">/100</span></span>
                    <span className={`score-verdict v-${verdict(r.score)[1]}`}>{verdict(r.score)[0]}</span>
                  </div>
                  <div className="meter" aria-hidden="true"><span className={`v-${verdict(r.score)[1]}`} style={{ width: `${r.score}%` }} /></div>
                  <p className="score-risk"><strong>{flagged.length}</strong> of {r.totals.entries} password{r.totals.entries === 1 ? "" : "s"} need attention</p>
                  <p className="muted-text">{r.totals.entries} password{r.totals.entries === 1 ? "" : "s"} scanned{result.skipped.length ? `, ${result.skipped.length} locked item${result.skipped.length === 1 ? "" : "s"} skipped` : ""}.</p>
                </>
              )}
            </div>
            <div className="stat-grid">
              <Stat label="Breached" value={result.breachChecked ? r.totals.breached : useHibp ? "?" : "off"} tone={r.totals.breached ? "bad" : "ok"} hint="Seen in a public data breach" />
              <Stat label="Weak" value={r.totals.weak} tone={r.totals.weak ? "bad" : "ok"} hint="Easy to guess" />
              <Stat label="Reused" value={r.totals.reused} tone={r.totals.reused ? "warn" : "ok"} hint="Same password on several entries" />
              <Stat label={`Old`} value={r.totals.old} tone={r.totals.old ? "warn" : "ok"} hint={`Unchanged for over ${OLD_AFTER_DAYS} days`} />
            </div>
          </section>

          <section className="card">
            <div className="list-heading">
              <div>
                <p className="eyebrow">PASSWORDS</p>
                <h2>{flagged.length ? "Needs attention" : "All clear"}</h2>
              </div>
              <span className="item-count">{String(flagged.length).padStart(2, "0")} {flagged.length === 1 ? "ITEM" : "ITEMS"}</span>
            </div>
            {flagged.length > 0 && (
              <div className="chips" role="tablist" aria-label="Filter findings">
                {FILTERS.map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={filter === k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>
                    {l}{k !== "all" && ` (${r.totals[k]})`}
                  </button>
                ))}
              </div>
            )}
            {flagged.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon" aria-hidden="true">✓</span>
                <strong>{r.totals.entries ? "No problems found" : "Nothing to scan yet"}</strong>
                <p>{r.totals.entries ? "None of your scanned passwords are weak, reused, old or known to be breached." : "Add passwords in the Passwords tab, then scan again."}</p>
              </div>
            ) : (
              <div className="password-items">
                {shown.map((x) => (
                  <article className="item finding" key={x.id}>
                    <div className="password-item-top">
                      <div className="site-avatar" aria-hidden="true">{(x.site || "?").slice(0, 1).toUpperCase()}</div>
                      <div className="item-main">
                        <strong className="site-name">{x.site}</strong>
                        <span className="item-label">{[x.label, x.username].filter(Boolean).join(" · ") || "No username"} · {x.path}</span>
                      </div>
                    </div>
                    <div className="flags">
                      {x.flags.breached && <span className="flag bad">Found in {x.breachedCount.toLocaleString()} breach{x.breachedCount === 1 ? "" : "es"}</span>}
                      {x.flags.weak && <span className="flag bad">{x.strength.label} password</span>}
                      {x.flags.reused && <span className="flag warn">Reused on {x.reusedWith.length} other{x.reusedWith.length === 1 ? "" : "s"}</span>}
                      {x.flags.old && <span className="flag warn">Unchanged for {x.ageDays} days</span>}
                    </div>
                    <ul className="finding-notes">
                      {x.flags.breached && <li>Change this password everywhere you use it, right away.</li>}
                      {x.flags.weak && x.strength.issues.length > 0 && <li>{x.strength.issues.join(". ")}.</li>}
                      {x.flags.reused && <li>Also used by: {x.reusedWith.map((o) => o.site).join(", ")}. Give each account its own password.</li>}
                    </ul>
                  </article>
                ))}
              </div>
            )}
            <p className="muted-text small-print">Strength is an estimate based on length, variety and common patterns. “Unchanged” counts from the entry's last edit.</p>
          </section>

          <section className="card">
            <div className="list-heading">
              <div>
                <p className="eyebrow">DEV SECRETS</p>
                <h2>Rotation</h2>
              </div>
              <span className="item-count">{result.secrets.length} SCANNED</span>
            </div>
            {dueSecrets.length === 0 ? (
              <p className="muted-text">{result.secrets.length ? "No secrets are overdue or due within a week." : "No developer secrets yet."}</p>
            ) : (
              <div className="password-items">
                {dueSecrets.map((s) => (
                  <article className="item finding" key={s.id}>
                    <div className="password-item-top">
                      <div className="item-main">
                        <strong className="site-name mono">{s.name}</strong>
                        <span className="item-label">{s.environment} · {s.path}</span>
                      </div>
                      <span className={`flag ${s.rot.state === "overdue" ? "bad" : "warn"}`}>
                        {s.rot.state === "overdue" ? `Overdue by ${-s.rot.left} day${s.rot.left === -1 ? "" : "s"}` : `Due in ${s.rot.left} day${s.rot.left === 1 ? "" : "s"}`}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {result.skipped.length > 0 && (
            <section className="card">
              <div className="list-heading">
                <div>
                  <p className="eyebrow">NOT SCANNED</p>
                  <h2>Locked items</h2>
                </div>
              </div>
              <p className="muted-text">These need their extra password. It is used for this scan only and is forgotten when you leave this page. Locked entries inside a locked folder show up here once the folder is included.</p>
              {unlockMsg && <p className="notice" role="status">{unlockMsg}</p>}
              {error && <p className="error">{error}</p>}
              <div className="password-items">
                {result.skipped.map((s) => (
                  <div className="folder" key={s.id}>
                    <span className="skip-name">{s.type === "folder" ? "Folder" : s.kind === "secrets" ? "Secret folder" : "Password"}: {s.name}<span className="item-label"> · {s.type === "folder" ? s.path : `in ${s.path}`}</span>{s.reason === "wrong" && <span className="flag bad">Wrong password</span>}</span>
                    <button className="ghost small" disabled={busy} onClick={() => include(s).catch((e) => setError(e.message))}>Include in scan</button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, tone, hint }) {
  return (
    <div className={`card stat stat-${tone}`}>
      <span className="stat-value">{value}</span>
      <strong>{label}</strong>
      <span className="muted-text">{hint}</span>
    </div>
  );
}
