import { Link } from "react-router-dom";
import { heightEta } from "../lib/clock";
import { formatGnot, shortAddress, splitSkills } from "../lib/format";
import { useChainClock } from "../lib/useChainClock";
import type { Job } from "../types";
import { StatusBadge } from "./StatusBadge";

export function JobCard({ job }: { job: Job }) {
  const skills = splitSkills(job.skills);
  const clock = useChainClock();
  const deadlineHeight =
    job.state === "open" ? job.bidDeadlineHeight : job.deliveryDeadline;
  const eta = heightEta(deadlineHeight, clock);
  const biddingClosed =
    job.state === "open" && clock !== null && clock.height >= deadlineHeight;
  return (
    <article className="job-card">
      <div className="job-card-head">
        <StatusBadge state={job.state} />
        <span className="job-budget">{formatGnot(job.budget)}</span>
      </div>
      <h3>
        <Link to={`/job/${job.id}`}>{job.title}</Link>
      </h3>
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
      <dl className="job-meta">
        <div>
          <dt>Client</dt>
          <dd title={job.client}>{shortAddress(job.client)}</dd>
        </div>
        <div>
          <dt>
            {job.state === "open"
              ? biddingClosed
                ? "Bidding closed"
                : "Bids close"
              : "Delivery"}
          </dt>
          <dd>
            {deadlineHeight > 0 ? (
              <>
                height {deadlineHeight}
                {eta ? <span className="muted small"> ({eta})</span> : null}
              </>
            ) : (
              "not set"
            )}
          </dd>
        </div>
        <div>
          <dt>Escrow</dt>
          <dd>{formatGnot(job.escrow)}</dd>
        </div>
      </dl>
      <Link className="card-link" to={`/job/${job.id}`}>
        Open job
      </Link>
    </article>
  );
}
