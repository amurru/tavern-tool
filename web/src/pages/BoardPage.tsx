import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { JobCard } from "../components/JobCard";
import { Pagination } from "../components/Pagination";
import { fetchJobs, fetchStats } from "../lib/gno";
import { formatGnot } from "../lib/format";
import { usePolling } from "../lib/usePolling";

const PAGE_SIZE = 9;

type StatusFilter =
  | "open"
  | "all"
  | "assigned"
  | "submitted"
  | "disputed"
  | "completed"
  | "cancelled"
  | "abandoned";

type SortMode = "newest" | "budget" | "closing";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "open", label: "Open for bids" },
  { value: "all", label: "All jobs" },
  { value: "assigned", label: "Assigned" },
  { value: "submitted", label: "Submitted" },
  { value: "disputed", label: "Disputed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "abandoned", label: "Abandoned" },
];

export function BoardPage() {
  const { data, error, loading, refresh } = usePolling(
    () => fetchJobs(0, 100),
    "board",
  );
  const statsPoll = usePolling(() => fetchStats(), "board-stats");
  const [status, setStatus] = useState<StatusFilter>("open");
  const [skill, setSkill] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<SortMode>("newest");
  const [offset, setOffset] = useState(0);

  const jobs = data?.jobs ?? [];
  const stats = statsPoll.data;
  const openJobs = jobs.filter((job) => job.state === "open");
  const escrowed = openJobs.reduce((sum, job) => sum + job.escrow, 0);

  const filtered = useMemo(() => {
    const needle = skill.trim().toLowerCase();
    const list = jobs.filter((job) => {
      if (status !== "all" && job.state !== status) {
        return false;
      }
      if (category !== "all" && job.category !== category) {
        return false;
      }
      if (needle && !job.skills.toLowerCase().includes(needle) && !job.title.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
    if (sort === "budget") {
      return [...list].sort((a, b) => b.budget - a.budget);
    }
    if (sort === "closing") {
      const key = (job: (typeof list)[number]) =>
        job.state === "open" ? job.bidDeadlineHeight : Number.MAX_SAFE_INTEGER;
      return [...list].sort((a, b) => key(a) - key(b));
    }
    // The realm returns jobs newest first.
    return list;
  }, [jobs, status, skill, category, sort]);

  const categories = useMemo(
    () => Array.from(new Set(jobs.map((job) => job.category).filter(Boolean))).sort(),
    [jobs],
  );

  const pageItems = filtered.slice(offset, offset + PAGE_SIZE);

  function updateStatus(next: StatusFilter) {
    setStatus(next);
    setOffset(0);
  }

  return (
    <div className="page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Escrowed work on Gno</p>
          <h1>Hire a freelancer without trusting a platform.</h1>
          <p>
            Clients lock the budget in a Gno realm. Freelancers bid with a
            refundable commitment bond. Approval pays the work and writes a
            portable record anyone can read.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary" to="/post">
              Post a job
            </Link>
            <Link className="button button-quiet" to="/dashboard">
              Open dashboard
            </Link>
          </div>
        </div>
        <div className="hero-stats" aria-label="Bench activity">
          <div>
            <span>Open jobs</span>
            <strong>{stats ? stats.openJobs : data ? openJobs.length : "-"}</strong>
          </div>
          <div>
            <span>Escrowed</span>
            <strong>{data ? formatGnot(escrowed) : "-"}</strong>
          </div>
          <div>
            <span>Completed jobs</span>
            <strong>{stats ? stats.jobsCompleted : data ? jobs.filter((job) => job.state === "completed").length : "-"}</strong>
          </div>
          <div>
            <span>Paid to freelancers</span>
            <strong>{stats ? formatGnot(stats.totalPaid) : "-"}</strong>
          </div>
        </div>
      </section>

      <section className="how-strip" aria-label="How Bench works">
        <div>
          <strong>1. Escrow</strong>
          <p>The client locks the job budget inside the realm before work starts.</p>
        </div>
        <div>
          <strong>2. Bond</strong>
          <p>Freelancers bid with a refundable commitment bond, so both sides have skin in the game.</p>
        </div>
        <div>
          <strong>3. Settle</strong>
          <p>Approval pays out. Timeouts and a named arbiter cover silence and disputes.</p>
        </div>
      </section>

      <section className="section">
        <div className="section-heading">
          <div>
            <h2>Job board</h2>
            <p>Newest first. Browse without a wallet.</p>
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
                placeholder="Skill or title"
              />
            </label>
            <label className="field field-inline">
              <span>Status</span>
              <select
                value={status}
                onChange={(event) => updateStatus(event.target.value as StatusFilter)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-inline">
              <span>Sort</span>
              <select
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as SortMode);
                  setOffset(0);
                }}
              >
                <option value="newest">Newest</option>
                <option value="budget">Highest budget</option>
                <option value="closing">Closing soon</option>
              </select>
            </label>
            <label className="field field-inline">
              <span>Category</span>
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setOffset(0);
                }}
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option value={item} key={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <button className="button button-quiet" type="button" onClick={() => void refresh()}>
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <div className="notice notice-error notice-action" role="alert">
            <span>Could not read the realm: {error}</span>
            <button className="button button-quiet" type="button" onClick={() => void refresh()}>
              Try again
            </button>
          </div>
        ) : null}

        {loading && !data ? (
          <div className="grid grid-cards" aria-busy="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div className="job-card skeleton" key={index} />
            ))}
          </div>
        ) : !data ? null : pageItems.length ? (
          <>
            <div className="grid grid-cards">
              {pageItems.map((job) => (
                <JobCard job={job} key={job.id} />
              ))}
            </div>
            <Pagination
              offset={offset}
              limit={PAGE_SIZE}
              total={filtered.length}
              onChange={setOffset}
              noun="jobs"
            />
          </>
        ) : (
          <div className="empty-state">
            <h3>No jobs match this filter.</h3>
            <p>Try a different status or skill, or post the first job.</p>
            <Link className="button button-primary" to="/post">
              Post a job
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
