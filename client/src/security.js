// Password health checks. All analysis happens in the browser.
// Breach lookups use the Have I Been Pwned "Pwned Passwords" range API (k-anonymity):
// only the first 5 characters of a password's SHA-1 hash ever leave the browser.

const DAY = 86400000;
export const daysSince = (iso, now = Date.now()) => Math.floor((now - new Date(iso).getTime()) / DAY);

const COMMON = new Set(
  ("password password1 password123 passw0rd p@ssw0rd p@ssword 123456 1234567 12345678 123456789 1234567890 qwerty qwerty123 " +
    "qwertyuiop abc123 letmein welcome welcome1 admin admin123 administrator login iloveyou monkey dragon football baseball " +
    "master sunshine princess shadow superman trustno1 whatever changeme default test test123 secret hello123 000000 111111 " +
    "123123 654321 666666 121212 zaq12wsx 1q2w3e4r 1qaz2wsx asdfgh asdfghjkl zxcvbnm").split(" ")
);

export const LABELS = ["Very weak", "Weak", "Fair", "Strong", "Excellent"];

// Rough entropy-based strength estimate with a few pattern penalties.
export function strength(pw) {
  const issues = [];
  const len = pw.length;
  const pool = (/[a-z]/.test(pw) ? 26 : 0) + (/[A-Z]/.test(pw) ? 26 : 0) + (/\d/.test(pw) ? 10 : 0) + (/[^A-Za-z0-9]/.test(pw) ? 33 : 0);
  // A password built from very few distinct characters is far weaker than its length suggests.
  const effectiveLen = Math.min(len, new Set(pw).size * 3);
  let bits = effectiveLen * Math.log2(pool || 1);
  const lower = pw.toLowerCase();
  const lettersOnly = lower.replace(/[^a-z]/g, "");
  const stripped = lower.replace(/[0-9!@#$%^&*._-]+$/, "");

  if (COMMON.has(lower) || COMMON.has(stripped) || COMMON.has(lettersOnly)) {
    bits = Math.min(bits, 10);
    issues.push("Is a very common password");
  }
  if (/(.)\1{2,}/.test(pw)) { bits -= 6; issues.push("Has repeated characters"); }
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|asdf|sdfg|zxcv)/i.test(pw)) {
    bits -= 10;
    issues.push("Contains an easy sequence (1234, abcd, qwerty…)");
  }
  if (len >= 6 && new Set(pw).size <= 3) issues.push("Uses only a few different characters");
  if (/^\d+$/.test(pw)) issues.push("Only digits");
  else if (/^[a-z]+$/i.test(pw)) issues.push("Only letters");
  if (len < 8) issues.push("Shorter than 8 characters");
  else if (len < 12) issues.push("Shorter than 12 characters");

  bits = Math.max(0, bits);
  const score = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, label: LABELS[score], bits: Math.round(bits), issues };
}

// ---------- Have I Been Pwned (k-anonymity) ----------

export async function sha1Hex(text) {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

async function fetchRange(prefix) {
  const url = `https://api.pwnedpasswords.com/range/${prefix}`;
  let res;
  try {
    res = await fetch(url, { headers: { "Add-Padding": "true" } });
  } catch {
    res = await fetch(url); // retry without the optional padding header
  }
  if (!res.ok) throw new Error(`Breach service returned ${res.status}`);
  const map = new Map();
  for (const line of (await res.text()).split("\n")) {
    const [suffix, n] = line.trim().split(":");
    if (suffix) map.set(suffix.toUpperCase(), Number(n) || 0); // padded fake rows have count 0
  }
  return map;
}

// Returns { counts: Map<password, timesSeenInBreaches>, failed: number }.
// `cache` (a Map keyed by SHA-1 hash, never by the password) remembers answers between scans.
export async function checkPwned(passwords, cache = new Map(), onProgress = () => {}) {
  const unique = [...new Set(passwords)].filter(Boolean);
  const hashOf = new Map(await Promise.all(unique.map(async (p) => [p, await sha1Hex(p)])));
  const byPrefix = new Map();
  for (const hash of new Set(hashOf.values())) {
    if (cache.has(hash)) continue;
    const prefix = hash.slice(0, 5);
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix).push(hash);
  }
  const prefixes = [...byPrefix.keys()];
  const total = prefixes.length;
  let done = 0;
  let failed = 0;
  async function worker() {
    while (prefixes.length) {
      const prefix = prefixes.pop();
      try {
        const range = await fetchRange(prefix);
        for (const hash of byPrefix.get(prefix)) cache.set(hash, range.get(hash.slice(5)) || 0);
      } catch {
        failed += byPrefix.get(prefix).length;
      }
      onProgress(++done, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, prefixes.length) }, worker));
  const counts = new Map();
  for (const [p, hash] of hashOf) if (cache.has(hash)) counts.set(p, cache.get(hash));
  return { counts, failed };
}

// ---------- report ----------

export const OLD_AFTER_DAYS = 365;

// entries: [{ id, site, label, username, password, path, updatedAt }]
// pwned: Map<password, count> (may be empty if breach checking was off or failed)
export function buildReport(entries, pwned, now = Date.now()) {
  const byPassword = new Map();
  for (const e of entries) {
    if (!byPassword.has(e.password)) byPassword.set(e.password, []);
    byPassword.get(e.password).push(e);
  }
  const rows = entries.map((e) => {
    const s = strength(e.password);
    const breachedCount = pwned.get(e.password) || 0;
    const group = byPassword.get(e.password);
    const reusedWith = group.length > 1 ? group.filter((x) => x.id !== e.id) : [];
    const ageDays = daysSince(e.updatedAt, now);
    const flags = {
      breached: breachedCount > 0,
      weak: s.score <= 1,
      reused: reusedWith.length > 0,
      old: ageDays > OLD_AFTER_DAYS,
    };
    // Health 0..1: a breached password counts as fully compromised.
    const penalty = Math.min(1, (flags.breached ? 1 : 0) + (flags.weak ? 0.5 : 0) + (flags.reused ? 0.4 : 0) + (flags.old ? 0.15 : 0));
    return { ...e, strength: s, breachedCount, reusedWith, ageDays, flags, health: 1 - penalty };
  });
  const count = (k) => rows.filter((r) => r.flags[k]).length;
  const score = rows.length ? Math.round((rows.reduce((a, r) => a + r.health, 0) / rows.length) * 100) : null;
  return {
    rows,
    score,
    totals: { entries: rows.length, breached: count("breached"), weak: count("weak"), reused: count("reused"), old: count("old") },
    reuseGroups: [...byPassword.values()].filter((g) => g.length > 1),
  };
}

// ---------- secret rotation ----------

// meta: decrypted secret metadata { rotateDays, rotatedAt }, row.createdAt as a fallback.
export function rotationStatus(meta, createdAt, now = Date.now()) {
  const last = meta.rotatedAt || createdAt;
  const age = daysSince(last, now);
  if (!meta.rotateDays) return { state: "none", age };
  const left = meta.rotateDays - age;
  return { state: left < 0 ? "overdue" : left <= 7 ? "soon" : "ok", age, left };
}
