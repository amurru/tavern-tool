import { Link } from "react-router-dom";
import { heightEta } from "../lib/clock";
import { formatGnot, shortAddress, splitSkills } from "../lib/format";
import { activeDeadline } from "../lib/job";
import { useChainClock } from "../lib/useChainClock";
import type { Job } from "../types";
import { StatusBadge } from "./StatusBadge";

export function JobCard({ job }: { job: Job }) {
  const skills = splitSkills(job.skills);
  const clock = useChainClock();
  const deadline = activeDeadline(job);
  const eta = deadline ? heightEta(deadline.height, clock) : null;
  const biddingClosed =
    job.state === "open" &&
    deadline !== null &&
    clock !== null &&
    clock.height >= deadline.height;
  return (
    <article className="job-card">
      <div className="job-card-head">
        <StatusBadge state={job.state} />
        <span className="job-budget">{formatGnot(job.budget)}</span>
      </div>
      <h3>
        <Link to={`/job/${job.id}`}>{job.title}</Link>
      </h3>
      {job.category ? <span className="job-category">{job.category}</span> : null}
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
        {deadline ? (
          <div>
            <dt>{biddingClosed ? "Bidding closed" : deadline.label}</dt>
            <dd>
              {deadline.height > 0 ? (
                <>
                  height {deadline.height}
                  {eta ? <span className="muted small"> ({eta})</span> : null}
                </>
              ) : (
                "not set"
              )}
            </dd>
          </div>
        ) : null}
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
