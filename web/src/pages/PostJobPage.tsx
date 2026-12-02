import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { TxStatus } from "../components/TxStatus";
import { callRealm } from "../lib/adena";
import {
  formatGnot,
  isAddress,
  isHex64,
  MAX_WINDOW_BLOCKS,
  parseGnot,
  utf8Length,
} from "../lib/format";
import { useTx } from "../lib/useTx";
import { useWallet } from "../WalletContext";

export function PostJobPage() {
  const navigate = useNavigate();
  const { address } = useWallet();
  const tx = useTx();

  const [title, setTitle] = useState("");
  const [descriptionHash, setDescriptionHash] = useState("");
  const [skills, setSkills] = useState("");
  const [budget, setBudget] = useState("");
  const [bidWindow, setBidWindow] = useState("500");
  const [deliveryWindow, setDeliveryWindow] = useState("1000");
  const [reviewWindow, setReviewWindow] = useState("100");
  const [arbiter, setArbiter] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const parsedBudget = parseGnot(budget);

  function validate(): string | null {
    if (!title.trim() || utf8Length(title.trim()) > 128) {
      return "Title must be between 1 and 128 bytes.";
    }
    if (!isHex64(descriptionHash)) {
      return "Description hash must be 64 lowercase hex characters.";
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
    const result = await tx.run(() =>
      callRealm({
        fn: "PostJob",
        args: [
          title.trim(),
          descriptionHash.trim(),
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
        The attached GNOT is stored in the realm until approval, abandonment or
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
          <span>Description hash</span>
          <input
            value={descriptionHash}
            onChange={(event) => setDescriptionHash(event.target.value)}
            placeholder="64 lowercase hex characters"
          />
          <small>
            Commit to the brief off-chain. A repository commit or file hash works.
          </small>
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
            Posting sends exactly {parsedBudget !== null ? formatGnot(parsedBudget) : "0 GNOT"} to
            the realm.
          </p>
          <button
            className="button button-primary"
            type="submit"
            disabled={tx.state.status === "pending"}
          >
            {tx.state.status === "pending" ? "Posting..." : "Post job"}
          </button>
        </div>

        <TxStatus state={tx.state} />
      </form>
    </div>
  );
}
