import { useEffect, useState } from "react";
import { loadChainClock, type ChainClock } from "./clock";

// The clock is re-read on this interval while a component is mounted. The
// loader dedupes concurrent reads and only hits the RPC when its sample is
// older than its TTL, so many mounted cards still cost one request.
const REFRESH_MS = 30_000;

// useChainClock samples the chain and keeps the sample fresh. It returns null
// until the first sample arrives, so callers can render heights alone.
export function useChainClock(): ChainClock | null {
  const [clock, setClock] = useState<ChainClock | null>(null);

  useEffect(() => {
    let cancelled = false;
    const update = () => {
      loadChainClock()
        .then((value) => {
          if (!cancelled) {
            setClock(value);
          }
        })
        .catch(() => {
          // Heights remain readable without an estimate.
        });
    };
    update();
    const interval = window.setInterval(update, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  return clock;
}
