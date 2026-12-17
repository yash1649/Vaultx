// Parse and write .env files. Everything runs in the browser.

// Parses KEY=value lines. Handles comments, `export KEY=...`, "double" and 'single' quotes,
// \n escapes inside double quotes, and quoted values that span several lines.
// If a key appears twice the last value wins.
export function parseEnv(text) {
  const out = new Map();
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const name = m[1];
    let rest = m[2];
    let value;
    const quote = rest[0] === '"' || rest[0] === "'" ? rest[0] : null;
    if (quote) {
      let body = rest.slice(1);
      let end = findClosingQuote(body, quote);
      while (end === -1 && i + 1 < lines.length) {
        body += "\n" + lines[++i];
        end = findClosingQuote(body, quote);
      }
      if (end === -1) end = body.length; // unterminated: take the rest
      value = body.slice(0, end);
      if (quote === '"') value = value.replace(/\\(n|r|t|"|\\)/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", '"': '"', "\\": "\\" }[c]));
    } else {
      value = rest.replace(/\s+#.*$/, "").trim();
    }
    out.set(name, value);
  }
  return [...out].map(([name, value]) => ({ name, value }));
}

function findClosingQuote(s, quote) {
  for (let i = 0; i < s.length; i++) {
    if (quote === '"' && s[i] === "\\") { i++; continue; }
    if (s[i] === quote) return i;
  }
  return -1;
}

// Quote a value only when it needs it.
function formatValue(v) {
  if (v === "") return "";
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(v)) return v;
  return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"';
}

export const toEnv = (entries) => entries.map((e) => `${e.name}=${formatValue(e.value)}`).join("\n");

// Best-guess secret type from a name and value, used when importing a .env file.
export function guessType(name, value) {
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value)) return "Private key / certificate";
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/\s]*@/i.test(value) || /(DATABASE|DB|MONGO|REDIS|POSTGRES|MYSQL)[A-Z_]*(URL|URI)$/i.test(name)) return "Database URL";
  if (/(TOKEN|BEARER|JWT)/i.test(name)) return "Access token";
  if (/(API[_-]?KEY|SECRET|ACCESS[_-]?KEY|CLIENT[_-]?SECRET)/i.test(name)) return "API key";
  return "Environment variable";
}
