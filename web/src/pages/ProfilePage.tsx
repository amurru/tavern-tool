import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Pagination } from "../components/Pagination";
import { fetchJob, fetchProfile } from "../lib/gno";
import {
  formatGnot,
  isAddress,
  outcomeLabel,
  shortAddress,
} from "../lib/format";
import { usePolling } from "../lib/usePolling";
import type { ProfilePage as ProfileData } from "../types";

const PAGE_SIZE = 10;

interface ProfileBundle {
  profile: ProfileData;
  titles: Record<number, string>;
}

export function ProfilePage() {
  const { address = "" } = useParams();
  const valid = isAddress(address);
  const [offset, setOffset] = useState(0);

  const { data, error, loading, refresh } = usePolling<ProfileBundle>(
    async () => {
      if (!valid) {
        throw new Error("Invalid address");
      }
      const profile = await fetchProfile(address, offset, PAGE_SIZE);
      const jobs = await Promise.all(
        profile.records.map(async (record) => {
          try {
            return await fetchJob(record.jobID);
          } catch {
            return null;
          }
        }),
      );
      const titles: Record<number, string> = {};
      for (const job of jobs) {
        if (job) {
          titles[job.id] = job.title;
        }
      }
      return { profile, titles };
    },
    `profile-${address}-${offset}`,
  );

  if (!valid) {
    return (
      <div className="page">
        <div className="empty-state">
          <h2>Profile not found</h2>
          <p>That is not a valid g1 address.</p>
          <Link className="button button-primary" to="/">
            Back to the job board
          </Link>
        </div>
      </div>
    );
  }

  const profile = data?.profile;
  const records = profile?.records ?? [];
  const received = records
    .filter((record) => record.role === "freelancer")
    .reduce((sum, record) => sum + record.amount, 0);
  const released = records
    .filter((record) => record.role === "client")
    .reduce((sum, record) => sum + record.amount, 0);

  return (
    <div className="page">
      <section className="profile-head">
        <div>
          <p className="eyebrow">Public profile</p>
          <h1>{shortAddress(address)}</h1>
          <p className="address-block">{address}</p>
        </div>
        <button className="button button-quiet" type="button" onClick={() => void refresh()}>
          Refresh
        </button>
      </section>

      <section className="stat-grid">
        <div className="stat">
          <span>Settled jobs</span>
          <strong>{profile?.total ?? 0}</strong>
        </div>
        <div className="stat">
          <span>Received as freelancer</span>
          <strong>{formatGnot(received)}</strong>
        </div>
        <div className="stat">
          <span>Paid to freelancers</span>
          <strong>{formatGnot(released)}</strong>
        </div>
      </section>

      {error ? (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Work history</h2>
            <p>Records written when a job settled on-chain.</p>
          </div>
        </div>

        {loading && !data ? (
          <p className="muted">Loading...</p>
        ) : records.length ? (
          <>
            <div className="record-list">
              {records.map((record) => {
                const title = data?.titles[record.jobID] || `Job #${record.jobID}`;
                return (
                  <article className="record-card" key={`${record.jobID}-${record.role}`}>
                    <div className="record-head">
                      <div>
                        <h3>
                          <Link to={`/job/${record.jobID}`}>{title}</Link>
                        </h3>
                        <span className="muted">
                          {record.role} - job #{record.jobID}
                        </span>
                      </div>
                      <span className={`outcome outcome-${record.outcome}`}>
                        {outcomeLabel(record.outcome)}
                      </span>
                    </div>
                    <dl className="record-meta">
                      <div>
                        <dt>Amount</dt>
                        <dd>{formatGnot(record.amount)}</dd>
                      </div>
                      <div>
                        <dt>Completed height</dt>
                        <dd>{record.completedHeight}</dd>
                      </div>
                      <div>
                        <dt>Late</dt>
                        <dd>{record.late ? "yes" : "no"}</dd>
                      </div>
                      <div>
                        <dt>Counterparty</dt>
                        <dd title={record.role === "client" ? record.freelancer : record.client}>
                          {shortAddress(
                            record.role === "client" ? record.freelancer : record.client,
                          )}
                        </dd>
                      </div>
                    </dl>
                    {record.deliverableHash ? (
                      <p className="muted small">
                        Deliverable <code>{record.deliverableHash.slice(0, 16)}...</code>
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
            <Pagination
              offset={offset}
              limit={PAGE_SIZE}
              total={profile?.total ?? records.length}
              onChange={setOffset}
              noun="records"
            />
          </>
        ) : (
          <div className="empty-inline">
            <p>No settled work records yet.</p>
            <Link className="button button-quiet" to="/">
              Browse jobs
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
