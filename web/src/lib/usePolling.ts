import { useCallback, useEffect, useRef, useState } from "react";

export function usePolling<T>(
  loader: () => Promise<T>,
  key: string,
  intervalMs = 5000,
) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const load = useCallback(async (silent: boolean) => {
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    if (!silent) {
      setLoading(true);
    }
    try {
      const result = await loaderRef.current();
      if (mountedRef.current) {
        setData(result);
        setError(null);
      }
    } catch (error) {
      if (mountedRef.current) {
        setError(error instanceof Error ? error.message : "Request failed");
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    setData(null);
    setError(null);
    void load(false);

    const interval = window.setInterval(() => {
      void load(true);
    }, intervalMs);
    const onFocus = () => {
      void load(true);
    };
    window.addEventListener("focus", onFocus);

    return () => {
      mountedRef.current = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [key, intervalMs, load]);

  const refresh = useCallback(() => load(false), [load]);

  return { data, error, loading, refresh };
}
