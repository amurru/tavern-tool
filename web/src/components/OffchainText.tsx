import { useEffect, useState } from "react";
import {
  BriefNotFoundError,
  BriefUnavailableError,
  briefStoreEnabled,
  fetchBrief,
  MAX_BRIEF_BYTES,
  publishBrief,
  sha256Hex,
  type FetchedBrief,
} from "../lib/brief";
import { shortHash, utf8Length, safeHttpUrl } from "../lib/format";
import { CopyButton } from "./CopyButton";

type Status = "loading" | "ready" | "missing" | "unavailable" | "error";

interface OffchainTextProps {
  title: string;
  hash: string;
  description?: string;
  publishHint?: string;
}

// OffchainText renders text committed by an on-chain hash. The text is fetched
// from the brief store and re-hashed before it is shown. When it is missing,
// anyone holding the original text can restore it.
export function OffchainText({
  title,
  hash,
  description = "The on-chain fingerprint commits to text stored off chain.",
  publishHint = "Paste the exact original text. It is checked against the fingerprint before it is pinned, so a wrong draft cannot overwrite anything.",
}: OffchainTextProps) {
  const [status, setStatus] = useState<Status>("loading");
  const [content, setContent] = useState<FetchedBrief | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [draft, setDraft] = useState("");
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setContent(null);
    setError(null);
    setPublishError(null);
    if (!briefStoreEnabled()) {
      setStatus("missing");
      setError(
        "Brief publishing is not configured for this build. Set VITE_BRIEF_STORE_URL to enable it.",
      );
      return;
    }
    fetchBrief(hash)
      .then((data) => {
        if (!cancelled) {
          setContent(data);
          setStatus("ready");
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) {
          return;
        }
        if (caught instanceof BriefNotFoundError) {
          setStatus("missing");
        } else if (caught instanceof BriefUnavailableError) {
          setStatus("unavailable");
          setError(caught.message);
        } else {
          setStatus("error");
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hash, reloadKey]);

  async function publish() {
    setPublishError(null);
    if (!draft.trim()) {
      setPublishError("Paste the original text first.");
      return;
    }
    if (utf8Length(draft) > MAX_BRIEF_BYTES) {
      setPublishError(
        `The text must be ${MAX_BRIEF_BYTES.toLocaleString()} bytes or fewer.`,
      );
      return;
    }
    setPublishing(true);
    try {
      const actual = await sha256Hex(draft);
      if (actual !== hash) {
        setPublishError(
          "That text does not match the on-chain fingerprint. Check for missing or extra characters.",
        );
        return;
      }
      const published = await publishBrief(draft, hash);
      setContent({
        text: draft,
        hash,
        cid: published.cid,
        gatewayUrl: published.gatewayUrl,
      });
      setStatus("ready");
      setDraft("");
    } catch (caught) {
      setPublishError(
        caught instanceof Error ? caught.message : String(caught),
      );
    } finally {
      setPublishing(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {status === "ready" ? (
          <span className="brief-verified">Verified</span>
        ) : null}
      </div>

      {status === "loading" ? (
        <div className="empty-inline" role="status">
          <span className="spinner" aria-hidden="true" />
          Fetching the text from IPFS...
        </div>
      ) : null}

      {status === "ready" && content ? (
        <>
          <div className="brief-text">{content.text}</div>
          <div className="brief-meta">
            <span className="muted small">
              Fingerprint{" "}
              <code className="hash-code" title={hash}>
                {shortHash(hash)}
              </code>
            </span>
            <div className="brief-toolbar">
              <CopyButton value={hash} label="Copy fingerprint" />
              {safeHttpUrl(content.gatewayUrl) ? (
                <a
                  className="button button-quiet button-small"
                  href={safeHttpUrl(content.gatewayUrl) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                >
                  View on IPFS
                </a>
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      {status === "missing" ? (
        error ? (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        ) : (
          <div className="notice notice-info">
            This text has not been published to IPFS yet. The on-chain
            fingerprint is intact, but the content is not readable until someone
            publishes it.
          </div>
        )
      ) : null}

      {status === "unavailable" ? (
        <div className="notice notice-info">
          <p>
            The text is not available from IPFS right now. It may not be
            published yet, or the gateway may be temporarily unreachable.
          </p>
          {error ? <p className="small">{error}</p> : null}
        </div>
      ) : null}

      {status === "error" ? (
        <div className="notice notice-error" role="alert">
          <p>The text could not be fetched from IPFS. It may not be published yet.</p>
          {error ? <p className="small">{error}</p> : null}
        </div>
      ) : null}

      {status === "missing" || status === "unavailable" || status === "error" ? (
        <>
          <div className="brief-fingerprint">
            <span>On-chain fingerprint</span>
            <code className="hash-code" title={hash}>
              {hash}
            </code>
            <CopyButton value={hash} label="Copy" />
          </div>
          {briefStoreEnabled() ? (
            <>
              <div className="brief-toolbar">
                <button
                  className="button button-quiet button-small"
                  type="button"
                  onClick={() => setReloadKey((key) => key + 1)}
                >
                  Retry
                </button>
              </div>
              <details className="brief-fallback">
                <summary>I have the original text - publish it</summary>
                <div className="brief-publish">
                  <p className="muted small">{publishHint}</p>
                  <textarea
                    className="brief-input"
                    rows={6}
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      if (publishError) {
                        setPublishError(null);
                      }
                    }}
                    placeholder="Paste the original text..."
                  />
                  {publishError ? (
                    <div className="notice notice-error" role="alert">
                      {publishError}
                    </div>
                  ) : null}
                  <button
                    className="button button-primary button-small"
                    type="button"
                    onClick={() => void publish()}
                    disabled={publishing}
                  >
                    {publishing ? "Publishing..." : "Publish"}
                  </button>
                </div>
              </details>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
