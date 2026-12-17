import { useState, useEffect } from "react";
import Auth from "./components/Auth.jsx";
import Passwords from "./components/Passwords.jsx";
import Documents from "./components/Documents.jsx";
import Secrets from "./components/Secrets.jsx";
import SecurityReport from "./components/SecurityReport.jsx";
import { setToken } from "./api.js";

const PAGES = {
  passwords: { title: "Passwords", eyebrow: "PRIVATE STORAGE / 01", desc: "Your credentials, secured in one place." },
  documents: { title: "Documents", eyebrow: "PRIVATE STORAGE / 02", desc: "Your private files, secured in one place." },
  secrets: { title: "Dev secrets", eyebrow: "DEVELOPER TOOLS / 01", desc: "API keys, tokens and .env files, grouped by project and environment." },
  reports: { title: "Security reports", eyebrow: "DEVELOPER TOOLS / 02", desc: "Find breached, weak, reused and outdated passwords." },
};

export default function App() {
  // The encryption key lives only in memory: refreshing the page locks the vault.
  const [session, setSession] = useState(null);
  const [tab, setTab] = useState("passwords");
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem("vaultx-theme") !== "latte",
  );

  useEffect(() => {
    const theme = darkMode ? "mocha" : "latte";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("vaultx-theme", theme);
  }, [darkMode]);

  const lock = () => {
    setToken(null);
    setSession(null);
  };

  if (!session) return <Auth onUnlock={setSession} />;

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="VaultX home">
          <span className="brand-mark">V</span>
          <span>vault<span className="brand-accent">x</span></span>
        </a>

        <div className="sidebar-label">YOUR VAULT</div>

        <nav className="nav-list" aria-label="Vault sections">



          <button
            className={`nav-item ${tab === "passwords" ? "on" : ""}`}
            onClick={() => setTab("passwords")}
            aria-current={tab === "passwords" ? "page" : undefined}
          >
            <span className="nav-icon" aria-hidden="true">⌘</span>
            <span>Passwords</span>
            {tab === "passwords" && <span className="nav-indicator" />}
          </button>

          <button
            className={`nav-item ${tab === "documents" ? "on" : ""}`}
            onClick={() => setTab("documents")}
            aria-current={tab === "documents" ? "page" : undefined}
          >
            <span className="nav-icon" aria-hidden="true">▤</span>
            <span>Documents</span>
            {tab === "documents" && <span className="nav-indicator" />}
          </button>

          <div className="sidebar-label sub">TOOLS</div>

          <button
            className={`nav-item ${tab === "secrets" ? "on" : ""}`}
            onClick={() => setTab("secrets")}
            aria-current={tab === "secrets" ? "page" : undefined}
          >
            <span className="nav-icon" aria-hidden="true">$</span>
            <span>Dev secrets</span>
            {tab === "secrets" && <span className="nav-indicator" />}
          </button>

          <button
            className={`nav-item ${tab === "reports" ? "on" : ""}`}
            onClick={() => setTab("reports")}
            aria-current={tab === "reports" ? "page" : undefined}
          >
            <span className="nav-icon" aria-hidden="true">◎</span>
            <span>Security reports</span>
            {tab === "reports" && <span className="nav-indicator" />}
          </button>

          <div className="coming-soon">
            <div className="coming-soon-heading">
              <span>Coming soon</span>
              <span className="coming-soon-badge">IN DEVELOPMENT</span>
            </div>

            <ul className="coming-soon-features">
              <li>
                <span className="soon-title">Browser extension</span>
                <span>autofill</span>
              </li>
            </ul>
          </div>

        </nav>

        <div className="sidebar-bottom">
          <div className="vault-status">
            <span className="status-dot" />
            <span>Vault unlocked</span>
          </div>
          <div className="sidebar-note">ENCRYPTED SESSION</div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <span className="breadcrumb-muted">Vault</span>
            <span className="breadcrumb-separator">/</span>
            <span>{PAGES[tab].title}</span>
          </div>



          <div className="account">
            <span className="account-email">{session.email}</span>

            <div className="div">
              <button
                className="nav-item theme-toggle "
                onClick={() => setDarkMode((current) => !current)}
                aria-label={`Switch to ${darkMode ? "light" : "dark"} mode`}
                aria-pressed={darkMode}
              >
                <span className="nav-icon" aria-hidden="true">
                  {darkMode ? "☼" : "☾"}
                </span>
                <span>{darkMode ? "Light mode" : "Dark mode"}</span>
                <span className="theme-switch" aria-hidden="true">
                  <span className="theme-switch-thumb" />
                </span>
              </button>
            </div>


            <button className="lock-button" onClick={lock}>
              <span aria-hidden="true">↗</span>
              Lock vault
            </button>
          </div>
        </header>

        <main className="main-content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">{PAGES[tab].eyebrow}</p>
              <h1>{PAGES[tab].title}</h1>
              <p className="page-description">{PAGES[tab].desc}</p>
            </div>
            <div className="encryption-badge">
              <span className="status-dot" />
              <span>END-TO-END ENCRYPTED</span>
            </div>
          </div>

          <div className="content-panel">
            {tab === "passwords" && <Passwords encKey={session.encKey} />}
            {tab === "documents" && <Documents encKey={session.encKey} />}
            {tab === "secrets" && <Secrets encKey={session.encKey} />}
            {tab === "reports" && <SecurityReport encKey={session.encKey} />}
          </div>
        </main>
      </section>
    </div>
  );
}
