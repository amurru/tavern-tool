import { briefStoreEnabled, MAX_BRIEF_BYTES } from "../lib/brief";
import { shortHash, utf8Length } from "../lib/format";
import type { HashedField } from "../lib/useHashedField";
import { CopyButton } from "./CopyButton";

interface HashFieldProps {
  label: string;
  field: HashedField;
  textPlaceholder?: string;
  rows?: number;
}

// HashField is the shared "write text, get a fingerprint" input used for bid
// plans, deliverables and dispute reasons. It keeps the raw hex path available
// for users who already have a digest from another tool.
export function HashField({
  label,
  field,
  textPlaceholder,
  rows = 3,
}: HashFieldProps) {
  const overLimit = utf8Length(field.text) > MAX_BRIEF_BYTES;
  return (
    <div className="field">
      <span>{label}</span>
      {field.manual || !briefStoreEnabled() ? (
        <input
          value={field.manualHash}
          onChange={(event) => field.setManualHash(event.target.value)}
          placeholder="64 lowercase hex characters"
        />
      ) : (
        <>
          <textarea
            className="brief-input brief-input-short"
            rows={rows}
            value={field.text}
            onChange={(event) => field.setText(event.target.value)}
            placeholder={textPlaceholder}
          />
          <div className="brief-fingerprint">
            <span>Fingerprint</span>
            {field.hashState === "hashing" ? (
              <span className="muted small">Computing...</span>
            ) : field.hash ? (
              <code className="hash-code" title={field.hash}>
                {shortHash(field.hash)}
              </code>
            ) : (
              <span className="muted small">Write the text to compute it.</span>
            )}
            {field.hash ? <CopyButton value={field.hash} label="Copy" /> : null}
          </div>
          {overLimit ? (
            <small className="field-error">
              {utf8Length(field.text).toLocaleString()} bytes exceeds the{" "}
              {MAX_BRIEF_BYTES.toLocaleString()} byte limit.
            </small>
          ) : null}
        </>
      )}
      {briefStoreEnabled() ? (
        <label className="hash-mode">
          <input
            type="checkbox"
            checked={field.manual}
            onChange={(event) => field.setManual(event.target.checked)}
          />
          <span>I already have a hash</span>
        </label>
      ) : null}
    </div>
  );
}
