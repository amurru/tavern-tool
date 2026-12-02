import { Link } from "react-router-dom";
import { StatusBadge } from "../components/StatusBadge";
import { fetchJobs, fetchProfile } from "../lib/gno";
import {
  formatGnot,
  outcomeLabel,
  shortAddress,
} from "../lib/format";
import { usePolling } from "../lib/usePolling";
import type { Job, ProfilePage } from "../types";
import { useWallet } from "../WalletContext";

interface DashboardData {
  posted: Job[];
  profile: ProfilePage;
}

const EMPTY_PROFILE: ProfilePage = {
  address: "",
  records: [],
  offset: 0,
  limit: 100,
  total: 0,
};

export function DashboardPage() {
  const { address, connect, connecting } = useWallet();

  const { data, error, loading, refresh } = usePolling<DashboardData>(
    async () => {
      if (!address) {
        return { posted: [], profile: EMPTY_PROFILE };
      }
      const [jobsPage, profile] = await Promise.all([
        fetchJobs(0, 100),
        fetchProfile(address, 0, 100),
      ]);
      return {
        posted: jobsPage.jobs.filter((job) => job.client === address),
        profile,
      };
    },
    `dashboard-${address ?? "guest"}`,
  );

  if (!address) {
    return (
      <div className="page page-narrow">
        <div className="empty-state">
          <h1>Your Bench dashboard</h1>
          <p>
            Connect Adena to see the jobs you posted and the work records written
            for your address. Browsing does not need a wallet.
          </p>
          <button
            className="button button-primary"
            type="button"
            onClick={() => void connect()}
            disabled={connecting}
          >
            {connecting ? "Connecting..." : "Connect Adena"}
          </button>
          <Link className="button button-quiet" to="/">
            Browse jobs
          </Link>
        </div>
      </div>
    );
  }

  const posted = data?.posted ?? [];
  const profile = data?.profile ?? EMPTY_PROFILE;
  const openPosted = posted.filter((job) => job.state === "open").length;
  const received = profile.records
    .filter((record) => record.role === "freelancer")
    .reduce((sum, record) => sum + record.amount, 0);

  return (
    <div className="page">
      <section className="dashboard-head">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1>{shortAddress(address)}</h1>
          <p className="address-block">{address}</p>
        </div>
        <div className="dashboard-actions">
          <button className="button button-quiet" type="button" onClick={() => void refresh()}>
            Refresh
          </button>
          <Link className="button button-quiet" to="/">
            Find work
          </Link>
          <Link className="button button-primary" to="/post">
            Post a job
          </Link>
          <Link className="button button-quiet" to={`/u/${address}`}>
            Public profile
          </Link>
        </div>
      </section>

      <section className="stat-grid">
        <div className="stat">
          <span>Jobs posted</span>
          <strong>{posted.length}</strong>
        </div>
        <div className="stat">
          <span>Open jobs posted</span>
          <strong>{openPosted}</strong>
        </div>
        <div className="stat">
          <span>Settled work records</span>
          <strong>{profile.total}</strong>
        </div>
        <div className="stat">
          <span>Received as freelancer</span>
          <strong>{formatGnot(received)}</strong>
        </div>
      </section>

      {error ? (
        <div className="notice notice-error" role="alert">
          Could not read your dashboard: {error}
        </div>
      ) : null}

      <div className="dashboard-columns">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Jobs you posted</h2>
              <p>Escrow and bond custody are visible on each job page.</p>
            </div>
          </div>
          {loading && !data ? (
            <p className="muted">Loading...</p>
          ) : posted.length ? (
            <div className="list">
              {posted.map((job) => (
                <Link className="list-row" to={`/job/${job.id}`} key={job.id}>
                  <div>
                    <strong>{job.title}</strong>
                    <span className="muted">
                      {formatGnot(job.budget)} - {job.skills || "no skills"}
                    </span>
                  </div>
                  <StatusBadge state={job.state} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty-inline">
              <p>You have not posted a job yet.</p>
              <Link className="button button-primary" to="/post">
                Post the first one
              </Link>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Work records</h2>
              <p>Portable records where you were the client or freelancer.</p>
            </div>
            <Link className="button button-quiet" to={`/u/${address}`}>
              Full profile
            </Link>
          </div>
          {loading && !data ? (
            <p className="muted">Loading...</p>
          ) : profile.records.length ? (
            <div className="list">
              {profile.records.map((record) => (
                <Link
                  className="list-row"
                  to={`/job/${record.jobID}`}
                  key={`${record.jobID}-${record.role}`}
                >
                  <div>
                    <strong>Job #{record.jobID}</strong>
                    <span className="muted">
                      {record.role} - {outcomeLabel(record.outcome)}
                    </span>
                  </div>
                  <span className="amount">{formatGnot(record.amount)}</span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted">
              No settled work records yet. Bid on a job or approve a submission to
              create one.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
