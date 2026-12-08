import { config } from "../config";

// Deadlines in the realm are block heights. The chain clock turns them into
// wall-clock estimates by sampling the latest block and an older one.

export interface ChainClock {
  height: number;
  timeMs: number;
  msPerBlock: number;
  sampledAt: number;
}

interface BlockHeader {
  height: string;
  time: string;
}

interface BlockResult {
  block_meta?: { header?: BlockHeader };
  header?: BlockHeader;
  block?: { header?: BlockHeader };
}

interface RpcEnvelope<T> {
  result?: T;
  error?: { message?: string };
}

const SAMPLE_SPAN = 1000;
// A sample older than this is re-read: the estimate drifts as the chain moves.
const SAMPLE_TTL_MS = 60_000;
// Onyx averaged about 3.9s per block when this was written. The fallback only
// applies when the RPC cannot be sampled.
const FALLBACK_MS_PER_BLOCK = 4000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let cached: ChainClock | null = null;
let pending: Promise<ChainClock> | null = null;

async function rpc<T>(method: string, params: unknown): Promise<T> {
  const response = await fetch(config.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "bench-clock", method, params }),
  });
  if (!response.ok) {
    throw new Error(`RPC ${method} failed with status ${response.status}`);
  }
  const payload = (await response.json()) as RpcEnvelope<T>;
  if (payload.error) {
    throw new Error(payload.error.message || `RPC ${method} failed`);
  }
  if (!payload.result) {
    throw new Error(`RPC ${method} returned no result`);
  }
  return payload.result;
}

function headerOf(result: BlockResult): BlockHeader | null {
  return result.block_meta?.header ?? result.header ?? result.block?.header ?? null;
}

async function readClock(): Promise<ChainClock> {
  const latest = headerOf(await rpc<BlockResult>("block", {}));
  if (!latest) {
    throw new Error("Block header missing from RPC response");
  }
  const height = Number(latest.height);
  const timeMs = Date.parse(latest.time);
  if (!Number.isFinite(height) || !Number.isFinite(timeMs)) {
    throw new Error("Block header is not parseable");
  }

  let msPerBlock = FALLBACK_MS_PER_BLOCK;
  const olderHeight = height - SAMPLE_SPAN;
  if (olderHeight > 0) {
    try {
      const older = headerOf(
        await rpc<BlockResult>("block", { height: String(olderHeight) }),
      );
      if (older) {
        const span = (timeMs - Date.parse(older.time)) / (height - Number(older.height));
        if (Number.isFinite(span) && span > 200 && span < 60_000) {
          msPerBlock = span;
        }
      }
    } catch {
      // Keep the fallback estimate.
    }
  }
  return { height, timeMs, msPerBlock, sampledAt: Date.now() };
}

// loadChainClock samples the chain and caches it for SAMPLE_TTL_MS. Concurrent
// callers share the same request, and a stale sample is re-read on demand.
export function loadChainClock(force = false): Promise<ChainClock> {
  if (!force && cached && Date.now() - cached.sampledAt < SAMPLE_TTL_MS) {
    return Promise.resolve(cached);
  }
  if (!pending) {
    pending = readClock()
      .then((value) => {
        cached = value;
        return value;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  if (abs < MINUTE) {
    return `${Math.max(1, Math.round(abs / 1000))}s`;
  }
  if (abs < HOUR) {
    return `${Math.round(abs / MINUTE)}m`;
  }
  if (abs < DAY) {
    const hours = Math.floor(abs / HOUR);
    const minutes = Math.round((abs % HOUR) / MINUTE);
    return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  const days = Math.floor(abs / DAY);
  const hours = Math.round((abs % DAY) / HOUR);
  return hours ? `${days}d ${hours}h` : `${days}d`;
}

// heightEta estimates how far a block height is from now, for example
// "in 32m" or "12m ago". It anchors on when the height was sampled, not on the
// last block's timestamp, because an idle chain produces no blocks and its last
// block time can be hours old. It returns null when there is nothing to
// estimate.
export function heightEta(height: number, clock: ChainClock | null): string | null {
  if (!clock || height <= 0) {
    return null;
  }
  const when = clock.sampledAt + (height - clock.height) * clock.msPerBlock;
  const diff = when - Date.now();
  return diff >= 0 ? `in ${formatDuration(diff)}` : `${formatDuration(diff)} ago`;
}
