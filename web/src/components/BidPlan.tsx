import { useState } from "react";
import { BriefNotFoundError, briefStoreEnabled, fetchBrief } from "../lib/brief";
import { shortHash } from "../lib/format";
import { CopyButton } from "./CopyButton";

type State = "idle" | "loading" | "ready" | "missing" | "error";

// BidPlan lazily fetches and verifies the text behind a bid's plan hash. It
// only reads from the brief store, never publishes.
export function BidPlan({ hash }: { hash: string }) {
  const [state, setState] = useState<State>("idle");
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  async function toggle() {
    if (state === "ready") {
      setState("idle");
      return;
    }
    if (state === "loading") {
      return;
    }
    setState("loading");
    setError("");
    try {
      const brief = await fetchBrief(hash);
      setText(brief.text);
      setState("ready");
    } catch (caught) {
      if (caught instanceof BriefNotFoundError) {
        setState("missing");
      } else {
        setState("error");
        setError(caught instanceof Error ? caught.message : String(caught));
      }
    }
  }

  return (
    <div className="plan-block">
      <div className="plan-head">
        <span className="muted small">
          Plan <code title={hash}>{shortHash(hash)}</code>
        </span>
        <div className="brief-toolbar">
          <CopyButton value={hash} label="Copy" />
          {briefStoreEnabled() ? (
            <button
              className="button button-quiet button-small"
              type="button"
              onClick={() => void toggle()}
            >
              {state === "ready"
                ? "Hide plan"
                : state === "loading"
                  ? "Loading..."
                  : "Show plan"}
            </button>
          ) : null}
        </div>
      </div>
      {state === "ready" ? (
        <div className="brief-text brief-text-compact">{text}</div>
      ) : null}
      {state === "missing" ? (
        <p className="muted small">The plan was not published at this fingerprint.</p>
      ) : null}
      {state === "error" ? (
        <p className="muted small">Could not load the plan: {error}</p>
      ) : null}
    </div>
  );
}
