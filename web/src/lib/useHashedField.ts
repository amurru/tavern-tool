import { useEffect, useState } from "react";
import { briefStoreEnabled, publishBrief, sha256Hex } from "./brief";

export type HashState = "idle" | "hashing" | "ready" | "error";

export interface HashedField {
  text: string;
  setText: (value: string) => void;
  hash: string;
  hashState: HashState;
  manual: boolean;
  setManual: (value: boolean) => void;
  manualHash: string;
  setManualHash: (value: string) => void;
  value: string;
  publish: () => Promise<void>;
  reset: () => void;
}

// useHashedField keeps a text draft, its debounced SHA-256 fingerprint, and an
// optional manual hex override. `value` is always what should go on chain.
// Without a brief store, the manual hash input is the only usable mode.
export function useHashedField(
  initialManual = !briefStoreEnabled(),
): HashedField {
  const [text, setText] = useState("");
  const [hash, setHash] = useState("");
  const [hashState, setHashState] = useState<HashState>("idle");
  const [manual, setManual] = useState(initialManual);
  const [manualHash, setManualHash] = useState("");

  useEffect(() => {
    if (manual || !text) {
      setHash("");
      setHashState("idle");
      return;
    }
    let cancelled = false;
    setHashState("hashing");
    const timer = window.setTimeout(() => {
      sha256Hex(text)
        .then((computed) => {
          if (!cancelled) {
            setHash(computed);
            setHashState("ready");
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHash("");
            setHashState("error");
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, manual]);

  const value = manual ? manualHash.trim() : hash;

  async function publish() {
    if (manual || !text) {
      return;
    }
    if (!hash) {
      throw new Error("The text is still being fingerprinted. Try again.");
    }
    await publishBrief(text, hash);
  }

  function reset() {
    setText("");
    setHash("");
    setHashState("idle");
    setManualHash("");
  }

  return {
    text,
    setText,
    hash,
    hashState,
    manual,
    setManual,
    manualHash,
    setManualHash,
    value,
    publish,
    reset,
  };
}
