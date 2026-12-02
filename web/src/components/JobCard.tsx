import { Link } from "react-router-dom";
import { formatGnot, shortAddress, splitSkills } from "../lib/format";
import type { Job } from "../types";
import { StatusBadge } from "./StatusBadge";

export function JobCard({ job }: { job: Job }) {
  const skills = splitSkills(job.skills);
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
          <dt>{job.state === "open" ? "Bids close" : "Delivery"}</dt>
          <dd>
            {job.state === "open"
              ? `height ${job.bidDeadlineHeight}`
              : job.deliveryDeadline > 0
                ? `height ${job.deliveryDeadline}`
                : "not set"}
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
