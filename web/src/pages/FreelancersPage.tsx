import { useState } from "react";
import { Link } from "react-router-dom";
import { Pagination } from "../components/Pagination";
import { fetchFreelancers } from "../lib/gno";
import { formatGnot, shortAddress, splitSkills } from "../lib/format";
import { usePolling } from "../lib/usePolling";

const PAGE_SIZE = 12;

export function FreelancersPage() {
  const { data, error, loading, refresh } = usePolling(
    () => fetchFreelancers(0, 100),
    "freelancers",
  );
  const [skill, setSkill] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [offset, setOffset] = useState(0);

  const profiles = data?.profiles ?? [];
  const needle = skill.trim().toLowerCase();
  const filtered = profiles.filter((profile) => {
    if (availableOnly && !profile.available) {
      return false;
    }
    if (!needle) {
      return true;
    }
    return (
      profile.name.toLowerCase().includes(needle) ||
      profile.bio.toLowerCase().includes(needle) ||
      profile.skills.toLowerCase().includes(needle)
    );
  });
  const pageItems = filtered.slice(offset, offset + PAGE_SIZE);

  return (
    <div className="page">
      <section className="section">
        <div className="section-heading">
          <div>
            <h1>Freelancers</h1>
            <p>Profiles published on chain. Anyone can set one from their wallet.</p>
          </div>
          <div className="toolbar">
            <label className="field field-inline">
              <span>Search</span>
              <input
                value={skill}
                onChange={(event) => {
                  setSkill(event.target.value);
                  setOffset(0);
                }}
                placeholder="Name, skill or bio"
              />
            </label>
            <label className="field field-inline">
              <span>Availability</span>
              <select
                value={availableOnly ? "available" : "all"}
                onChange={(event) => {
                  setAvailableOnly(event.target.value === "available");
                  setOffset(0);
                }}
              >
                <option value="all">Everyone</option>
                <option value="available">Available only</option>
              </select>
            </label>
            <button className="button button-quiet" type="button" onClick={() => void refresh()}>
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <div className="notice notice-error" role="alert">
            Could not read the realm: {error}
          </div>
        ) : null}

        {loading && !data ? (
          <div className="grid grid-cards" aria-busy="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div className="job-card skeleton" key={index} />
            ))}
          </div>
        ) : pageItems.length ? (
          <>
            <div className="grid grid-cards">
              {pageItems.map((profile) => {
                const skills = splitSkills(profile.skills);
                return (
                  <article className="job-card" key={profile.address}>
                    <div className="talent-head">
                      <h3>
                        <Link to={`/u/${profile.address}`}>{profile.name}</Link>
                      </h3>
                      {profile.available ? (
                        <span className="pill-available">Available</span>
                      ) : null}
                    </div>
                    <p className="muted small" title={profile.address}>
                      {shortAddress(profile.address)}
                    </p>
                    {profile.bio ? <p className="talent-bio">{profile.bio}</p> : null}
                    <div className="skill-row">
                      {skills.length ? (
                        skills.map((item) => (
                          <span className="skill" key={item}>
                            {item}
                          </span>
                        ))
                      ) : (
                        <span className="skill skill-empty">No skills listed</span>
                      )}
                    </div>
                    <div className="talent-foot">
                      <span className="muted small">
                        {profile.rate > 0 ? `Asks ${formatGnot(profile.rate)}` : "Rate not set"}
                      </span>
                      <Link className="button button-quiet button-small" to={`/u/${profile.address}`}>
                        View profile
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
            <Pagination
              offset={offset}
              limit={PAGE_SIZE}
              total={filtered.length}
              onChange={setOffset}
              noun="freelancers"
            />
          </>
        ) : (
          <div className="empty-state">
            <h3>No freelancer profiles match.</h3>
            <p>Try a different search, or connect a wallet and publish your own profile.</p>
            <Link className="button button-primary" to="/dashboard">
              Open dashboard
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
