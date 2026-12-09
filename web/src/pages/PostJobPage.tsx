import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CopyButton } from "../components/CopyButton";
import { TxStatus } from "../components/TxStatus";
import { callRealm } from "../lib/adena";
import {
  briefStoreEnabled,
  MAX_BRIEF_BYTES,
  publishBrief,
  sha256Hex,
} from "../lib/brief";
import {
  formatGnot,
  isAddress,
  isHex64,
  MAX_WINDOW_BLOCKS,
  parseGnot,
  shortHash,
  utf8Length,
} from "../lib/format";
import { useTx } from "../lib/useTx";
import { useWallet } from "../WalletContext";

export function PostJobPage() {
  const navigate = useNavigate();
  const { address } = useWallet();
  const tx = useTx();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [brief, setBrief] = useState("");
  const [briefHash, setBriefHash] = useState("");
  const [hashState, setHashState] = useState<"idle" | "hashing" | "ready" | "error">("idle");
  const [useExistingHash, setUseExistingHash] = useState(!briefStoreEnabled());
  const [existingHash, setExistingHash] = useState("");
  const [skills, setSkills] = useState("");
  const [budget, setBudget] = useState("");
  const [bidWindow, setBidWindow] = useState("500");
  const [deliveryWindow, setDeliveryWindow] = useState("1000");
  const [reviewWindow, setReviewWindow] = useState("100");
  const [arbiter, setArbiter] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const parsedBudget = parseGnot(budget);

  useEffect(() => {
    if (useExistingHash || !brief) {
      setBriefHash("");
      setHashState("idle");
      return;
    }
    let cancelled = false;
    setHashState("hashing");
    const timer = window.setTimeout(() => {
      sha256Hex(brief)
        .then((hash) => {
          if (!cancelled) {
            setBriefHash(hash);
            setHashState("ready");
          }
        })
        .catch(() => {
          if (!cancelled) {
            setBriefHash("");
            setHashState("error");
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [brief, useExistingHash]);

  function validate(): string | null {
    if (!title.trim() || utf8Length(title.trim()) > 128) {
      return "Title must be between 1 and 128 bytes.";
    }
    if (useExistingHash) {
      if (!isHex64(existingHash)) {
        return "Brief fingerprint must be 64 lowercase hex characters.";
      }
    } else {
      if (!brief.trim()) {
        return "Write a job brief or use an existing brief fingerprint.";
      }
      if (utf8Length(brief) > MAX_BRIEF_BYTES) {
        return `Brief must be ${MAX_BRIEF_BYTES.toLocaleString()} bytes or fewer.`;
      }
      if (hashState === "error") {
        return "Could not fingerprint the brief. Try again.";
      }
    }
    if (utf8Length(skills) > 256) {
      return "Skills must be 256 bytes or fewer.";
    }
    if (parsedBudget === null) {
      return "Budget must be a positive amount in GNOT, up to 1,000,000,000.";
    }
    for (const [label, value] of [
      ["Bid window", bidWindow],
      ["Delivery window", deliveryWindow],
      ["Review window", reviewWindow],
    ] as const) {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_WINDOW_BLOCKS) {
        return `${label} must be a whole number from 1 to ${MAX_WINDOW_BLOCKS}.`;
      }
    }
    if (!isAddress(arbiter)) {
      return "Arbiter must be a valid g1 address.";
    }
    if (arbiter.trim() === address) {
      return "The arbiter cannot be the client.";
    }
    return null;
  }

  async function submit() {
    const error = validate();
    if (error) {
      setFormError(error);
      return;
    }
    if (parsedBudget === null) {
      return;
    }
    setFormError(null);
    let descriptionHash = existingHash.trim();
    if (!useExistingHash) {
      if (!briefStoreEnabled()) {
        setFormError(
          "Brief publishing is not configured. Set VITE_BRIEF_STORE_URL or use an existing fingerprint.",
        );
        return;
      }
      try {
        descriptionHash = await sha256Hex(brief);
      } catch (caught) {
        setFormError(
          caught instanceof Error
            ? caught.message
            : "Could not fingerprint the brief.",
        );
        return;
      }
      setPublishing(true);
      try {
        await publishBrief(brief, descriptionHash);
      } catch (caught) {
        setFormError(
          caught instanceof Error
            ? `Could not publish the brief: ${caught.message}`
            : "Could not publish the brief.",
        );
        return;
      } finally {
        setPublishing(false);
      }
    }
    const result = await tx.run(() =>
      callRealm({
        fn: "PostJob",
        args: [
          title.trim(),
          descriptionHash,
          category.trim(),
          skills.trim(),
          parsedBudget,
          Number(bidWindow),
          Number(deliveryWindow),
          Number(reviewWindow),
          arbiter.trim(),
        ],
        sendUgnot: parsedBudget,
      }),
    );
    if (result) {
      navigate("/dashboard");
    }
  }

  if (!address) {
    return (
      <div className="page page-narrow">
        <div className="empty-state">
          <h1>Connect a wallet to post a job</h1>
          <p>
            You need an Adena account on {import.meta.env.VITE_CHAIN_ID || "onyx-1"}.
            The client address is taken from the transaction caller, never from a
            form field.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page page-narrow">
      <div className="breadcrumb">
        <span>Post a job</span>
      </div>
      <h1>Escrow a job on Bench</h1>
      <p className="lede">
        The job brief is pinned to IPFS and only its fingerprint is stored in
        the realm. The attached GNOT is escrowed until approval, abandonment or
        a dispute resolution. The arbiter you name cannot be you or the winning
        freelancer.
      </p>

      <form
        className="panel form-panel"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span>Title</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={128}
            placeholder="Build a landing page"
          />
          <small>{utf8Length(title)}/128 bytes</small>
        </label>

        <label className="field">
          <span>Category (optional)</span>
          <input
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            maxLength={32}
            list="job-categories"
            placeholder="development"
          />
          <datalist id="job-categories">
            <option value="development" />
            <option value="design" />
            <option value="docs" />
            <option value="security" />
            <option value="data" />
            <option value="community" />
          </datalist>
          <small>{utf8Length(category)}/32 bytes. Used to filter the board.</small>
        </label>

        {!briefStoreEnabled() ? (
          <div className="notice notice-info" role="status">
            Brief publishing is not configured in this build. You can still post
            a job with an existing fingerprint.
          </div>
        ) : null}

        {useExistingHash ? (
          <label className="field">
            <span>Brief fingerprint</span>
            <input
              value={existingHash}
              onChange={(event) => setExistingHash(event.target.value)}
              placeholder="64 lowercase hex characters"
            />
            <small>
              Use this only if the brief is already published at this
              fingerprint.
            </small>
          </label>
        ) : (
          <>
            <label className="field">
              <span>Job brief</span>
              <textarea
                className="brief-input"
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
                rows={8}
                placeholder="Describe the work, the deliverable and how you will judge it..."
              />
              <small>
                {utf8Length(brief).toLocaleString()} /{" "}
                {MAX_BRIEF_BYTES.toLocaleString()} bytes. The text is pinned to
                IPFS; only its fingerprint goes on chain.
              </small>
            </label>

            <div className="brief-fingerprint">
              <span>Brief fingerprint</span>
              {hashState === "hashing" ? (
                <span className="muted small">Computing...</span>
              ) : briefHash ? (
                <code className="hash-code" title={briefHash}>
                  {shortHash(briefHash)}
                </code>
              ) : (
                <span className="muted small">
                  Write a brief to compute it.
                </span>
              )}
              {briefHash ? <CopyButton value={briefHash} label="Copy" /> : null}
            </div>
          </>
        )}

        <label className="field field-check">
          <input
            type="checkbox"
            checked={useExistingHash}
            onChange={(event) => setUseExistingHash(event.target.checked)}
          />
          <span>I already have a 64-character brief fingerprint</span>
        </label>

        <label className="field">
          <span>Skills</span>
          <input
            value={skills}
            onChange={(event) => setSkills(event.target.value)}
            maxLength={256}
            placeholder="gno, typescript, design"
          />
          <small>{utf8Length(skills)}/256 bytes</small>
        </label>

        <div className="form-grid">
          <label className="field">
            <span>Budget (GNOT)</span>
            <input
              inputMode="decimal"
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
              placeholder="20"
            />
            {parsedBudget !== null ? (
              <small>{formatGnot(parsedBudget)} will be escrowed.</small>
            ) : null}
          </label>
          <label className="field">
            <span>Arbiter address</span>
            <input
              value={arbiter}
              onChange={(event) => setArbiter(event.target.value)}
              placeholder="g1..."
            />
            <small>Decides a dispute if the client and freelancer cannot agree.</small>
          </label>
        </div>

        <div className="form-grid form-grid-three">
          <label className="field">
            <span>Bid window (blocks)</span>
            <input
              inputMode="numeric"
              value={bidWindow}
              onChange={(event) => setBidWindow(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Delivery window (blocks)</span>
            <input
              inputMode="numeric"
              value={deliveryWindow}
              onChange={(event) => setDeliveryWindow(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Review window (blocks)</span>
            <input
              inputMode="numeric"
              value={reviewWindow}
              onChange={(event) => setReviewWindow(event.target.value)}
            />
          </label>
        </div>

        {formError ? (
          <div className="notice notice-error" role="alert">
            {formError}
          </div>
        ) : null}

        <div className="form-footer">
          <p className="muted">
            {useExistingHash
              ? `Posting sends exactly ${parsedBudget !== null ? formatGnot(parsedBudget) : "0 GNOT"} to the realm.`
              : `The brief is pinned first, then ${parsedBudget !== null ? formatGnot(parsedBudget) : "0 GNOT"} is escrowed.`}
          </p>
          <button
            className="button button-primary"
            type="submit"
            disabled={publishing || tx.state.status === "pending"}
          >
            {publishing
              ? "Publishing brief..."
              : tx.state.status === "pending"
                ? "Posting..."
                : "Post job"}
          </button>
        </div>

        <TxStatus state={tx.state} />
        {publishing ? (
          <div className="tx-status tx-pending" role="status">
            <span className="spinner" aria-hidden="true" />
            Pinning the brief to IPFS...
          </div>
        ) : null}
      </form>
    </div>
  );
}
