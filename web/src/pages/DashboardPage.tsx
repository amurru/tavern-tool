import { Link } from "react-router-dom";
import { StatusBadge } from "../components/StatusBadge";
import { fetchBids, fetchBidsByAddress, fetchJobs, fetchProfile } from "../lib/gno";
import {
  formatGnot,
  outcomeLabel,
  shortAddress,
} from "../lib/format";
import { useChainClock } from "../lib/useChainClock";
import { usePolling } from "../lib/usePolling";
import type { Bid, Job, ProfilePage } from "../types";
import { useWallet } from "../WalletContext";

type AttentionTone = "urgent" | "waiting" | "info";

interface AttentionItem {
  key: string;
  label: string;
  detail: string;
  to: string;
  tone: AttentionTone;
}

interface DashboardData {
  posted: Job[];
  profile: ProfilePage;
  attention: AttentionItem[];
  myBids: Bid[];
  titles: Record<number, string>;
}

const EMPTY_PROFILE: ProfilePage = {
  address: "",
  profile: {
    address: "",
    name: "",
    bio: "",
    skills: "",
    rate: 0,
    available: false,
    updatedHeight: 0,
  },
  records: [],
  stats: {
    clientJobs: 0,
    clientPaid: 0,
    freelancerJobs: 0,
    freelancerEarned: 0,
    freelancerLate: 0,
    disputes: 0,
  },
  offset: 0,
  limit: 100,
  total: 0,
};

export function DashboardPage() {
  const { address, connect, connecting } = useWallet();
  const clock = useChainClock();

  const { data, error, loading, refresh } = usePolling<DashboardData>(
    async () => {
      if (!address) {
        return { posted: [], profile: EMPTY_PROFILE, attention: [], myBids: [], titles: {} };
      }
      const [jobsPage, profile, bidsPage] = await Promise.all([
        fetchJobs(0, 100),
        fetchProfile(address, 0, 100),
        fetchBidsByAddress(address, 0, 100),
      ]);
      const posted = jobsPage.jobs.filter((job) => job.client === address);
      const titles: Record<number, string> = {};
      for (const job of jobsPage.jobs) {
        titles[job.id] = job.title;
      }
      const attention: AttentionItem[] = [];

      for (const job of posted) {
        const to = `/job/${job.id}`;
        if (job.state === "submitted") {
          attention.push({
            key: `review-${job.id}`,
            label: `Review work on job #${job.id}`,
            detail: job.title,
            to,
            tone: "urgent",
          });
        } else if (job.state === "open") {
          attention.push({
            key: `bids-${job.id}`,
            label: `Open for bids: job #${job.id}`,
            detail: `${job.title} - accept a bid or cancel`,
            to,
            tone: "info",
          });
        } else if (job.state === "assigned") {
          attention.push({
            key: `delivery-${job.id}`,
            label: `Waiting for delivery: job #${job.id}`,
            detail: `${job.title} - claim abandonment after the deadline`,
            to,
            tone: "waiting",
          });
        } else if (job.state === "disputed") {
          attention.push({
            key: `dispute-${job.id}`,
            label: `Dispute open: job #${job.id}`,
            detail: `${job.title} - the arbiter decides`,
            to,
            tone: "waiting",
          });
        }
      }

      // Arbiter duties and accepted-freelancer duties need bid data. Only jobs
      // in custody states can have an accepted bid, and there are few of them.
      const custody = jobsPage.jobs.filter(
        (job) =>
          job.state === "assigned" ||
          job.state === "submitted" ||
          job.state === "disputed",
      );
      const bidPages = await Promise.all(
        custody.slice(0, 20).map((job) =>
          fetchBids(job.id, 0, 100).catch(() => null),
        ),
      );
      for (let index = 0; index < custody.length && index < bidPages.length; index++) {
        const job = custody[index];
        const to = `/job/${job.id}`;
        if (job.arbiter === address && job.state === "disputed") {
          attention.push({
            key: `arbiter-${job.id}`,
            label: `Resolve dispute on job #${job.id}`,
            detail: job.title,
            to,
            tone: "urgent",
          });
        }
        const accepted = bidPages[index]?.bids.find(
          (bid) => bid.id === job.acceptedBidID,
        );
        if (accepted?.freelancer !== address) {
          continue;
        }
        if (job.state === "assigned") {
          attention.push({
            key: `deliver-${job.id}`,
            label: `Submit your deliverable: job #${job.id}`,
            detail: job.title,
            to,
            tone: "urgent",
          });
        } else if (job.state === "submitted") {
          const canClaim = clock ? clock.height >= job.reviewDeadline : false;
          attention.push({
            key: `review-wait-${job.id}`,
            label: canClaim
              ? `Claim the review timeout: job #${job.id}`
              : `Waiting for client review: job #${job.id}`,
            detail: job.title,
            to,
            tone: canClaim ? "urgent" : "waiting",
          });
        }
      }

      if (!profile.profile.name) {
        attention.push({
          key: "profile",
          label: "Set up your profile",
          detail: "A name, skills and availability make you discoverable",
          to: `/u/${address}`,
          tone: "info",
        });
      }

      const order: Record<AttentionTone, number> = { urgent: 0, waiting: 1, info: 2 };
      attention.sort((a, b) => order[a.tone] - order[b.tone]);

      return { posted, profile, attention, myBids: bidsPage.bids, titles };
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
  const attention = data?.attention ?? [];
  const myBids = data?.myBids ?? [];
  const titles = data?.titles ?? {};
  const openPosted = posted.filter((job) => job.state === "open").length;
  const received = profile.stats.freelancerEarned;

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

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Needs your attention</h2>
            <p>Sorted by urgency, computed from the jobs you are part of.</p>
          </div>
        </div>
        {loading && !data ? (
          <p className="muted">Loading...</p>
        ) : attention.length ? (
          <div className="list">
            {attention.map((item) => (
              <Link
                className={`list-row attention-row attention-${item.tone}`}
                to={item.to}
                key={item.key}
              >
                <div>
                  <strong>{item.label}</strong>
                  <span className="muted">{item.detail}</span>
                </div>
                <span className="attention-open">Open</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted">Nothing needs you right now. Browse the board or post a job.</p>
        )}
      </section>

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

        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Your bids</h2>
              <p>Every bid you placed, newest first, across all jobs.</p>
            </div>
          </div>
          {loading && !data ? (
            <p className="muted">Loading...</p>
          ) : myBids.length ? (
            <div className="list">
              {myBids.map((bid) => (
                <Link className="list-row" to={`/job/${bid.jobID}`} key={bid.id}>
                  <div>
                    <strong>{titles[bid.jobID] || `Job #${bid.jobID}`}</strong>
                    <span className="muted">
                      Bid #{bid.id} - {bid.state} - bond {formatGnot(bid.bond)}
                    </span>
                  </div>
                  <span className="amount">{formatGnot(bid.amount)}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty-inline">
              <p>You have not placed a bid yet.</p>
              <Link className="button button-quiet" to="/">
                Find work
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
