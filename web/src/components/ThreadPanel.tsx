import { useEffect, useMemo, useState } from "react";
import { callRealm } from "../lib/adena";
import { fetchThread } from "../lib/gno";
import { shortAddress, shortHash, utf8Length } from "../lib/format";
import {
  buildThreadText,
  GENESIS_PREV,
  loadThread,
  MAX_SIGNED_BYTES,
  normalizeBody,
  publishThreadMessage,
  signThreadMessage,
  type ThreadMessage,
} from "../lib/thread";
import { usePolling } from "../lib/usePolling";
import type { Job } from "../types";
import { useWallet } from "../WalletContext";
import { CopyButton } from "./CopyButton";

interface ThreadPanelProps {
  job: Job;
  acceptedFreelancer: string | null;
}

type LoadState = "loading" | "ready" | "error";
type Busy = "signing" | "publishing" | "anchoring" | null;

// ThreadPanel shows the job's off-chain message thread. Every message is
// signed by its author and linked to the previous one by hash; the realm only
// stores anchored heads, so the whole history is provable from one anchor.
export function ThreadPanel({ job, acceptedFreelancer }: ThreadPanelProps) {
  const { address } = useWallet();
  const threadPoll = usePolling(
    () => fetchThread(job.id),
    `thread-${job.id}`,
    10000,
  );
  const anchors = useMemo(
    () => threadPoll.data?.anchors ?? [],
    [threadPoll.data],
  );
  const head = anchors.length ? anchors[anchors.length - 1].head : GENESIS_PREV;
  const anchorsKnown = Boolean(threadPoll.data);

  // A realm deployed before threads existed has no ThreadJSON. Hide the panel
  // there instead of showing an error; any other failure is still reported.
  const unsupported = Boolean(
    threadPoll.error &&
      /not declared|package not found|InvalidPkgPath/i.test(threadPoll.error),
  );

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [postError, setPostError] = useState<string | null>(null);

  const isParticipant =
    Boolean(address) &&
    (address === job.client ||
      address === job.arbiter ||
      address === acceptedFreelancer);

  useEffect(() => {
    if (!anchorsKnown) {
      return;
    }
    let cancelled = false;
    setLoadState("loading");
    setLoadError(null);
    loadThread(job.id, head)
      .then((loaded) => {
        if (!cancelled) {
          setMessages(loaded);
          setLoadState("ready");
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setMessages([]);
          setLoadError(caught instanceof Error ? caught.message : String(caught));
          setLoadState("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [job.id, head, anchorsKnown]);

  async function post() {
    setPostError(null);
    const normalized = normalizeBody(body);
    if (normalized.error) {
      setPostError(normalized.error);
      return;
    }
    const text = buildThreadText(job.id, head, normalized.body);
    if (utf8Length(text) > MAX_SIGNED_BYTES) {
      setPostError(
        `The signed message must be ${MAX_SIGNED_BYTES} bytes or fewer (it is ${utf8Length(text)}).`,
      );
      return;
    }
    try {
      setBusy("signing");
      const proof = await signThreadMessage(text);
      setBusy("publishing");
      const hash = await publishThreadMessage(proof);
      setBusy("anchoring");
      await callRealm({ fn: "AnchorThread", args: [job.id, hash] });
      setBody("");
      void threadPoll.refresh();
    } catch (caught) {
      setPostError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
    }
  }

  if (!threadPoll.data && !threadPoll.error) {
    // Still waiting for the realm's first answer: render nothing rather than
    // flashing a panel a realm without thread support would remove.
    return null;
  }
  if (unsupported) {
    return null;
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Thread</h2>
          <p>
            Messages are stored off chain, signed by their author, and committed
            on chain by hash.
          </p>
        </div>
        <button
          className="button button-quiet"
          type="button"
          onClick={() => void threadPoll.refresh()}
        >
          Refresh
        </button>
      </div>

      {threadPoll.error ? (
        <div className="notice notice-error" role="alert">
          Could not read the thread anchors: {threadPoll.error}
        </div>
      ) : null}

      {loadState === "loading" ? (
        <div className="empty-inline" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading the thread...
        </div>
      ) : null}

      {loadState === "error" ? (
        <div className="notice notice-error" role="alert">
          <p>The anchored thread could not be loaded from IPFS.</p>
          {loadError ? <p className="small">{loadError}</p> : null}
        </div>
      ) : null}

      {loadState === "ready" && messages.length === 0 ? (
        <p className="muted">
          No messages yet.{" "}
          {isParticipant
            ? "Start the thread below."
            : "The client, the accepted freelancer and the arbiter can post here."}
        </p>
      ) : null}

      {messages.length ? (
        <div className="thread-list">
          {messages.map((message) => (
            <article className="thread-message" key={message.hash}>
              <header className="thread-message-head">
                <strong title={message.signer}>
                  {shortAddress(message.signer)}
                </strong>
                {message.verified ? (
                  <span className="thread-signed">Signed</span>
                ) : (
                  <span
                    className="thread-unsigned"
                    title={message.verifyError ?? undefined}
                  >
                    Signature not verified
                  </span>
                )}
              </header>
              <div className="thread-message-body">{message.body}</div>
              <footer className="thread-message-meta muted small">
                <code title={message.hash}>{shortHash(message.hash)}</code>
                <CopyButton value={message.text} label="Copy signed text" />
              </footer>
            </article>
          ))}
        </div>
      ) : null}

      {anchors.length ? (
        <details className="thread-anchors">
          <summary>
            {anchors.length} anchored head{anchors.length === 1 ? "" : "s"}
          </summary>
          <ul>
            {[...anchors].reverse().map((anchor) => (
              <li key={anchor.head}>
                <code title={anchor.head}>{shortHash(anchor.head)}</code> by{" "}
                {shortAddress(anchor.by)} at height {anchor.height}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {isParticipant ? (
        <div className="thread-compose">
          <textarea
            className="brief-input"
            rows={4}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              if (postError) {
                setPostError(null);
              }
            }}
            placeholder="Write a message. Your wallet signs it; only the hash goes on chain."
          />
          {postError ? (
            <div className="notice notice-error" role="alert">
              {postError}
            </div>
          ) : null}
          <div className="thread-compose-actions">
            <button
              className="button button-primary button-small"
              type="button"
              onClick={() => void post()}
              disabled={busy !== null}
            >
              {busy === "signing"
                ? "Waiting for the wallet..."
                : busy === "publishing"
                  ? "Storing on IPFS..."
                  : busy === "anchoring"
                    ? "Anchoring on chain..."
                    : "Sign and post"}
            </button>
            <span className="muted small">
              {utf8Length(buildThreadText(job.id, head, body))} /{" "}
              {MAX_SIGNED_BYTES} bytes
            </span>
          </div>
        </div>
      ) : (
        <p className="muted small">
          Only the client, the accepted freelancer and the arbiter can post to
          this thread.
        </p>
      )}
    </section>
  );
}
