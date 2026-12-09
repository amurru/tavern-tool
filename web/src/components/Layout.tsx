import { Link, NavLink, Outlet } from "react-router-dom";
import { config, gnowebRealmUrl } from "../config";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "./WalletButton";

export function Layout() {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <Link className="brand" to="/">
          <span className="brand-mark">B</span>
          <span>
            <strong>Bench</strong>
            <small>hire on Gno</small>
          </span>
        </Link>
        <nav className="main-nav" aria-label="Main">
          <NavLink to="/" end>
            Jobs
          </NavLink>
          <NavLink to="/freelancers">Freelancers</NavLink>
          <NavLink to="/post">Post a job</NavLink>
          <NavLink to="/dashboard">Dashboard</NavLink>
        </nav>
        <div className="header-actions">
          <ThemeToggle />
          <WalletButton />
        </div>
      </header>

      <main className="site-main" id="main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div>
          <strong>Bench</strong> - escrowed work on {config.chainId}.
        </div>
        <div className="footer-links">
          <a href={gnowebRealmUrl} target="_blank" rel="noreferrer">
            gnoweb realm
          </a>
          <a href={config.gnoscanUrl} target="_blank" rel="noreferrer">
            GnoScan
          </a>
          <a href="https://docs.gno.land" target="_blank" rel="noreferrer">
            Gno docs
          </a>
        </div>
      </footer>
    </div>
  );
}
