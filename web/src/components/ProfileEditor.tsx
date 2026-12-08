import { useState } from "react";
import { callRealm } from "../lib/adena";
import { parseGnot, utf8Length } from "../lib/format";
import { useTx } from "../lib/useTx";
import type { UserProfile } from "../types";
import { TxStatus } from "./TxStatus";

// Keep in sync with MaxNameLen, MaxBioLen and MaxSkillsLen in realm/state.gno.
const MAX_NAME_BYTES = 32;
const MAX_BIO_BYTES = 512;
const MAX_SKILLS_BYTES = 256;

// rateToInput renders ugnot as an editable GNOT decimal without losing
// sub-GNOT precision.
function rateToInput(rate: number): string {
  if (rate <= 0) {
    return "";
  }
  const whole = Math.floor(rate / 1_000_000);
  const fraction = rate % 1_000_000;
  if (fraction === 0) {
    return String(whole);
  }
  return `${whole}.${String(fraction).padStart(6, "0").replace(/0+$/, "")}`;
}

interface ProfileEditorProps {
  profile: UserProfile;
  onSaved: () => void;
  onClose: () => void;
}

export function ProfileEditor({ profile, onSaved, onClose }: ProfileEditorProps) {
  const tx = useTx();
  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const [skills, setSkills] = useState(profile.skills);
  const [rate, setRate] = useState(rateToInput(profile.rate));
  const [available, setAvailable] = useState(profile.available);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim() || utf8Length(name.trim()) > MAX_NAME_BYTES) {
      setError(`Name must be between 1 and ${MAX_NAME_BYTES} bytes.`);
      return;
    }
    if (utf8Length(bio) > MAX_BIO_BYTES) {
      setError(`Bio must be ${MAX_BIO_BYTES} bytes or fewer.`);
      return;
    }
    if (utf8Length(skills) > MAX_SKILLS_BYTES) {
      setError(`Skills must be ${MAX_SKILLS_BYTES} bytes or fewer.`);
      return;
    }
    let rateUgnot = 0;
    if (rate.trim()) {
      const parsed = parseGnot(rate);
      if (parsed === null) {
        setError("Rate must be a positive GNOT amount, or empty.");
        return;
      }
      rateUgnot = parsed;
    }
    setError(null);
    const result = await tx.run(() =>
      callRealm({
        fn: "SetProfile",
        args: [
          name.trim(),
          bio,
          skills.trim(),
          rateUgnot,
          available ? "true" : "false",
        ],
      }),
    );
    if (result) {
      onSaved();
    }
  }

  return (
    <form
      className="panel form-panel"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="panel-heading">
        <div>
          <h2>Edit your profile</h2>
          <p>Visible to everyone on the marketplace. Stored on chain.</p>
        </div>
        <button className="button button-quiet button-small" type="button" onClick={onClose}>
          Close
        </button>
      </div>

      <label className="field">
        <span>Display name</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_NAME_BYTES}
          placeholder="Ada"
        />
        <small>{utf8Length(name)}/{MAX_NAME_BYTES} bytes</small>
      </label>

      <label className="field">
        <span>Bio</span>
        <textarea
          className="brief-input brief-input-short"
          rows={4}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          placeholder="What you build, how you work, what you are known for"
        />
        <small>{utf8Length(bio)}/{MAX_BIO_BYTES} bytes</small>
      </label>

      <div className="form-grid">
        <label className="field">
          <span>Skills</span>
          <input
            value={skills}
            onChange={(event) => setSkills(event.target.value)}
            maxLength={MAX_SKILLS_BYTES}
            placeholder="gno, typescript, design"
          />
          <small>{utf8Length(skills)}/{MAX_SKILLS_BYTES} bytes</small>
        </label>
        <label className="field">
          <span>Rate (GNOT, optional)</span>
          <input
            inputMode="decimal"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            placeholder="5"
          />
          <small>An advertised ask. Leave empty to hide it.</small>
        </label>
      </div>

      <label className="field field-check">
        <input
          type="checkbox"
          checked={available}
          onChange={(event) => setAvailable(event.target.checked)}
        />
        <span>Available for new work</span>
      </label>

      {error ? (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="form-footer">
        <p className="muted">Saved with one transaction from your wallet.</p>
        <button
          className="button button-primary"
          type="submit"
          disabled={tx.state.status === "pending"}
        >
          {tx.state.status === "pending" ? "Saving..." : "Save profile"}
        </button>
      </div>

      <TxStatus state={tx.state} />
    </form>
  );
}
