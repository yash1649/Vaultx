import { useState, useEffect } from "react";
import Auth from "./components/Auth.jsx";
import Passwords from "./components/Passwords.jsx";
import Documents from "./components/Documents.jsx";
import { setToken } from "./api.js";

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

          <div className="coming-soon">
            <div className="coming-soon-heading">
              <span>Coming soon</span>
              <span className="coming-soon-badge">IN DEVELOPMENT</span>
            </div>

            <ul className="coming-soon-features">
              <li><button
                className={`nav-item ${tab === ""}`}
              >
                <span className="nav-icon" aria-hidden="true">▤</span>
                Secrets manager <span>ENV, API keys</span>
                {tab === "documents" && <span className="nav-indicator" />}
              </button></li>
              <li><button
                className={`nav-item ${tab === ""}`}
              >
                <span className="nav-icon" aria-hidden="true">▤</span>
                 Browser extension<span>authofill </span>
                {tab === "documents" && <span className="nav-indicator" />}
              </button></li>
              <li><button
                className={`nav-item ${tab === ""}`}
              >
                <span className="nav-icon" aria-hidden="true">▤</span>
                Breach & security reports
                {tab === "documents" && <span className="nav-indicator" />}
              </button></li>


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
            <span>{tab === "passwords" ? "Passwords" : "Documents"}</span>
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
              <p className="eyebrow">PRIVATE STORAGE / 01</p>
              <h1>{tab === "passwords" ? "Passwords" : "Documents"}</h1>
              <p className="page-description">
                {tab === "passwords"
                  ? "Your credentials, secured in one place."
                  : "Your private files, secured in one place."}
              </p>
            </div>
            <div className="encryption-badge">
              <span className="status-dot" />
              <span>END-TO-END ENCRYPTED</span>
            </div>
          </div>

          <div className="content-panel">
            {tab === "passwords" ? (
              <Passwords encKey={session.encKey} />
            ) : (
              <Documents encKey={session.encKey} />
            )}
          </div>
        </main>
      </section>
    </div>
  );
}
