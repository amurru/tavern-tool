import { useEffect, useState } from "react";
import { loadChainClock, type ChainClock } from "./clock";

// useChainClock samples the chain once and shares the result across callers.
// It returns null until the sample arrives, so callers render heights alone.
export function useChainClock(): ChainClock | null {
  const [clock, setClock] = useState<ChainClock | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadChainClock()
      .then((value) => {
        if (!cancelled) {
          setClock(value);
        }
      })
      .catch(() => {
        // Heights remain readable without an estimate.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return clock;
}
