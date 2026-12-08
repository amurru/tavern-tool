import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Pagination } from "../components/Pagination";
import { ProfileEditor } from "../components/ProfileEditor";
import { fetchJob, fetchProfile } from "../lib/gno";
import {
  formatGnot,
  isAddress,
  outcomeLabel,
  shortAddress,
  splitSkills,
} from "../lib/format";
import { usePolling } from "../lib/usePolling";
import type { ProfilePage as ProfileData, UserProfile } from "../types";
import { useWallet } from "../WalletContext";

const PAGE_SIZE = 10;

const EMPTY_USER_PROFILE: UserProfile = {
  address: "",
  name: "",
  bio: "",
  skills: "",
  rate: 0,
  available: false,
  updatedHeight: 0,
};

interface ProfileBundle {
  profile: ProfileData;
  titles: Record<number, string>;
}

export function ProfilePage() {
  const { address = "" } = useParams();
  const { address: walletAddress } = useWallet();
  const valid = isAddress(address);
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(false);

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
  const declared = profile?.profile ?? EMPTY_USER_PROFILE;
  const records = profile?.records ?? [];
  const received = profile?.stats.freelancerEarned ?? 0;
  const released = profile?.stats.clientPaid ?? 0;
  const disputes = profile?.stats.disputes ?? 0;
  const isOwnProfile = Boolean(walletAddress) && walletAddress === address;
  const declaredSkills = splitSkills(declared.skills);

  return (
    <div className="page">
      <section className="profile-head">
        <div>
          <p className="eyebrow">Public profile</p>
          <h1>{declared.name || shortAddress(address)}</h1>
          <p className="address-block">{address}</p>
        </div>
        <div className="toolbar">
          {isOwnProfile ? (
            <button
              className="button button-primary"
              type="button"
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? "Stop editing" : "Edit profile"}
            </button>
          ) : null}
          <button className="button button-quiet" type="button" onClick={() => void refresh()}>
            Refresh
          </button>
        </div>
      </section>

      {editing && isOwnProfile ? (
        <ProfileEditor
          profile={declared}
          onSaved={() => {
            setEditing(false);
            void refresh();
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}

      <section className="panel panel-compact">
        <div className="panel-heading">
          <div>
            <h2>{declared.name || "No profile published"}</h2>
            <p>{declared.bio || "This address has not set a bio yet."}</p>
          </div>
          {declared.available ? (
            <span className="pill-available">Available for work</span>
          ) : null}
        </div>
        <div className="skill-row">
          {declaredSkills.length ? (
            declaredSkills.map((skill) => (
              <span className="skill" key={skill}>
                {skill}
              </span>
            ))
          ) : (
            <span className="skill skill-empty">No skills listed</span>
          )}
        </div>
        <div className="brief-meta">
          <span className="muted small">
            {declared.rate > 0 ? `Asks ${formatGnot(declared.rate)}` : "Rate not set"}
          </span>
          <span className="muted small">
            {declared.updatedHeight > 0
              ? `Profile updated at height ${declared.updatedHeight}`
              : "Profile never updated"}
          </span>
        </div>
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
        <div className="stat">
          <span>Disputes</span>
          <strong>{disputes}</strong>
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
