import { useState } from "react";
import Auth from "./components/Auth.jsx";
import Passwords from "./components/Passwords.jsx";
import Documents from "./components/Documents.jsx";
import { setToken } from "./api.js";

export default function App() {
  // The encryption key lives only in memory: refreshing the page locks the vault.
  const [session, setSession] = useState(null); // { email, encKey }
  const [tab, setTab] = useState("passwords");

  const lock = () => {
    setToken(null);
    setSession(null);
  };

  if (!session) return <Auth onUnlock={setSession} />;

  return (
    <div className="shell">
      <header className="bar">
        <h1 className="brand">Vault<span>X</span></h1>
        <nav className="tabs">
          <button className={tab === "passwords" ? "on" : ""} onClick={() => setTab("passwords")}>Passwords</button>
          <button className={tab === "documents" ? "on" : ""} onClick={() => setTab("documents")}>Documents</button>
        </nav>
        <div className="who">
          <span>{session.email}</span>
          <button className="ghost" onClick={lock}>Lock vault</button>
        </div>
      </header>
      <main>
        {tab === "passwords" ? <Passwords encKey={session.encKey} /> : <Documents encKey={session.encKey} />}
      </main>
    </div>
  );
}
