import { useState } from "react";
import { api, setToken } from "../api.js";
import { deriveKeys } from "../crypto.js";

export default function Auth({ onUnlock }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (mode === "register" && password.length < 10) {
      setError("Use at least 10 characters. This password can't be recovered if you forget it.");
      return;
    }
    setBusy(true);
    try {
      const { authHash, encKey } = await deriveKeys(email, password);
      const { token } = await (mode === "login" ? api.login : api.register)(email.trim().toLowerCase(), authHash);
      setToken(token);
      onUnlock({ email: email.trim().toLowerCase(), encKey });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-panel">
        <h1 className="brand big">Vault<span>X</span></h1>
        <p className="lede">Passwords and documents, encrypted in your browser before they're stored.</p>
        <form onSubmit={submit}>
          <label>Email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label>Master password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Working…" : mode === "login" ? "Unlock vault" : "Create vault"}
          </button>
        </form>
        <button className="link" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Create a vault" : "Already have a vault? Unlock it"}
        </button>
      </div>
    </div>
  );
}
