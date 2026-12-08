import { Link, useParams } from "react-router-dom";
import { BidPlan } from "../components/BidPlan";
import { CopyButton } from "../components/CopyButton";
import { JobActions } from "../components/JobActions";
import { OffchainText } from "../components/OffchainText";
import { StatusBadge } from "../components/StatusBadge";
import { TxStatus } from "../components/TxStatus";
import { gnowebRenderUrl } from "../config";
import { callRealm } from "../lib/adena";
import { heightEta } from "../lib/clock";
import { fetchBids, fetchJob } from "../lib/gno";
import { formatGnot, shortAddress, splitSkills } from "../lib/format";
import { useChainClock } from "../lib/useChainClock";
import { usePolling } from "../lib/usePolling";
import { useTx } from "../lib/useTx";
import type { Job } from "../types";
import { useWallet } from "../WalletContext";

// activeDeadline returns the one deadline that matters for the current state.
// Historical heights live in the timeline instead.
function activeDeadline(job: Job): { label: string; height: number } | null {
  switch (job.state) {
    case "open":
      return { label: "Bid deadline", height: job.bidDeadlineHeight };
    case "assigned":
      return { label: "Delivery deadline", height: job.deliveryDeadline };
    case "submitted":
      return { label: "Review deadline", height: job.reviewDeadline };
    case "disputed":
      return { label: "Dispute deadline", height: job.disputeDeadline };
    default:
      return null;
  }
}

// timelineRows reconstructs the job's history from stored state. Accept and
// dispute heights are derived from their deadlines and windows.
function timelineRows(job: Job) {
  const rows: { label: string; height: number }[] = [
    { label: "Posted", height: job.createdHeight },
  ];
  if (job.acceptedBidID > 0) {
    rows.push({
      label: "Bid accepted",
      height: job.deliveryDeadline - job.deliveryWindowBlocks,
    });
  }
  if (job.submittedHeight > 0) {
    rows.push({ label: "Work submitted", height: job.submittedHeight });
  }
  if (job.disputeDeadline > 0) {
    rows.push({
      label: "Dispute opened",
      height: job.disputeDeadline - job.reviewWindowBlocks,
    });
  }
  return rows;
}

export function JobPage() {
  const { id } = useParams();
  const jobID = Number(id);
  const validID = Number.isInteger(jobID) && jobID > 0;

  const jobPoll = usePolling(
    () => (validID ? fetchJob(jobID) : Promise.resolve(null)),
    `job-${jobID}`,
  );
  const bidPoll = usePolling(
    () => (validID ? fetchBids(jobID, 0, 100) : Promise.resolve(null)),
    `bids-${jobID}`,
  );

  const job = jobPoll.data;
  const bids = bidPoll.data?.bids ?? [];
  const acceptedBid = bids.find((bid) => bid.id === job?.acceptedBidID) ?? null;
  const { address } = useWallet();
  const clock = useChainClock();
  const acceptTx = useTx();
  const refreshAll = () => {
    void jobPoll.refresh();
    void bidPoll.refresh();
  };

  async function acceptBid(bidID: number) {
    if (!job) {
      return;
    }
    const result = await acceptTx.run(() =>
      callRealm({ fn: "AcceptBid", args: [job.id, bidID] }),
    );
    if (result) {
      refreshAll();
    }
  }

  if (!validID) {
    return <NotFound />;
  }
  if (jobPoll.loading && !job) {
    return <div className="page loading-page">Loading job #{jobID}...</div>;
  }
  if (!job) {
    return <NotFound />;
  }

  const skills = splitSkills(job.skills);

  return (
    <div className="page">
      <div className="breadcrumb">
        <Link to="/">Job board</Link>
        <span>/</span>
        <span>Job #{job.id}</span>
      </div>

      <section className="job-hero">
        <div>
          <div className="job-hero-top">
            <StatusBadge state={job.state} />
            <span className="job-id">Job #{job.id}</span>
            <CopyButton value={window.location.href} label="Copy link" />
          </div>
          <h1>{job.title}</h1>
          <div className="skill-row">
            {skills.length ? (
              skills.map((skill) => (
                <span className="skill" key={skill}>
                  {skill}
                </span>
              ))
            ) : (
              <span className="skill skill-empty">No skills listed</span>
            )}
          </div>
        </div>
        <div className="job-hero-money">
          <span>Budget</span>
          <strong>{formatGnot(job.budget)}</strong>
          <span>Escrow held</span>
          <strong>{formatGnot(job.escrow)}</strong>
        </div>
      </section>

      <div className="job-layout">
        <div className="job-main">
          <OffchainText
            title="Job brief"
            hash={job.descriptionHash}
            description="The on-chain fingerprint commits to an off-chain brief."
            publishHint="Paste the exact brief the client used. It is checked against the fingerprint before it is pinned, so a wrong draft cannot overwrite anything."
          />

          <section className="panel">
            <h2>Job details</h2>
            <dl className="detail-grid">
              <div className="detail-row">
                <dt>Client</dt>
                <dd>
                  <Link to={`/u/${job.client}`} title={job.client}>
                    {shortAddress(job.client)}
                  </Link>
                </dd>
              </div>
              <div className="detail-row">
                <dt>Arbiter</dt>
                <dd>
                  <Link to={`/u/${job.arbiter}`} title={job.arbiter}>
                    {shortAddress(job.arbiter)}
                  </Link>
                </dd>
              </div>
              {(() => {
                const row = activeDeadline(job);
                if (!row) {
                  return null;
                }
                const eta = heightEta(row.height, clock);
                return (
                  <div className="detail-row">
                    <dt>{row.label}</dt>
                    <dd>
                      height {row.height}
                      {eta ? <span className="muted small"> ({eta})</span> : null}
                    </dd>
                  </div>
                );
              })()}
            </dl>
            <div className="timeline">
              <h3>Timeline</h3>
              {timelineRows(job).map((row) => {
                const eta = heightEta(row.height, clock);
                return (
                  <div className="timeline-row" key={row.label}>
                    <span className="timeline-dot" aria-hidden="true" />
                    <span>{row.label}</span>
                    <span className="muted small">
                      height {row.height}
                      {eta ? ` (${eta})` : ""}
                    </span>
                  </div>
                );
              })}
              <div className="timeline-row">
                <span className="timeline-dot" aria-hidden="true" />
                <span>Now</span>
                <span className="muted small">{job.state === "completed" ? "Settled" : "In progress"}</span>
              </div>
            </div>
          </section>

          {job.deliverableHash ? (
            <OffchainText
              title="Delivered work"
              hash={job.deliverableHash}
              description="The freelancer's submission, committed by hash."
              publishHint="Paste the exact deliverable text the freelancer submitted."
            />
          ) : null}

          {job.disputeReasonHash ? (
            <OffchainText
              title="Dispute reason"
              hash={job.disputeReasonHash}
              description="The reason recorded when the dispute was raised."
              publishHint="Paste the exact dispute reason text."
            />
          ) : null}

          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Bids</h2>
                <p>
                  {bidPoll.data?.total ?? bids.length} bid
                  {(bidPoll.data?.total ?? bids.length) === 1 ? "" : "s"} on this job.
                </p>
              </div>
              <button
                className="button button-quiet"
                type="button"
                onClick={refreshAll}
              >
                Refresh
              </button>
            </div>

            {bidPoll.error ? (
              <div className="notice notice-error" role="alert">
                {bidPoll.error}
              </div>
            ) : null}

            {bids.length ? (
              <div className="bid-list">
                {bids.map((bid) => (
                  <article
                    className={`bid-card ${bid.id === job.acceptedBidID ? "bid-accepted" : ""}`}
                    key={bid.id}
                  >
                    <div className="bid-card-head">
                      <strong>Bid #{bid.id}</strong>
                      <span className={`bid-state bid-${bid.state}`}>{bid.state}</span>
                    </div>
                    <div className="bid-card-body">
                      <span title={bid.freelancer}>{shortAddress(bid.freelancer)}</span>
                      <span>{formatGnot(bid.amount)}</span>
                      <span>bond {formatGnot(bid.bond)}</span>
                    </div>
                    {bid.planHash ? <BidPlan hash={bid.planHash} /> : null}
                    {job.state === "open" &&
                    bid.state === "active" &&
                    address === job.client ? (
                      <button
                        className="button button-primary button-small"
                        type="button"
                        onClick={() => void acceptBid(bid.id)}
                        disabled={acceptTx.state.status === "pending"}
                      >
                        Accept bid #{bid.id}
                      </button>
                    ) : null}
                    {bid.id === job.acceptedBidID ? (
                      <p className="muted">Accepted bid. The bond stays locked until settlement.</p>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p className="muted">No bids yet.</p>
            )}
            <TxStatus state={acceptTx.state} />
          </section>
        </div>

        <aside className="job-side">
          <JobActions job={job} bids={bids} onDone={refreshAll} />

          <div className="panel panel-compact">
            <h3>On gnoweb</h3>
            <p className="muted">
              The same realm renders a public page for this job and exposes
              function help links.
            </p>
            <a
              className="button button-quiet"
              href={gnowebRenderUrl(`/job/${job.id}`)}
              target="_blank"
              rel="noreferrer"
            >
              Open gnoweb page
            </a>
          </div>

          {acceptedBid ? (
            <div className="panel panel-compact">
              <h3>Accepted freelancer</h3>
              <p className="address-block" title={acceptedBid.freelancer}>
                {acceptedBid.freelancer}
              </p>
              <Link className="button button-quiet" to={`/u/${acceptedBid.freelancer}`}>
                View profile
              </Link>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="page">
      <div className="empty-state">
        <h2>Job not found</h2>
        <p>This job ID does not exist on the configured realm.</p>
        <Link className="button button-primary" to="/">
          Back to the job board
        </Link>
      </div>
    </div>
  );
}
