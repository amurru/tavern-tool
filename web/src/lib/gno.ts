import { config } from "../config";
import type {
  BidsByAddressPage,
  BidsPage,
  Job,
  JobsPage,
  MarketStats,
  ProfilePage,
  ProfilesPage,
  ThreadPage,
} from "../types";

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: unknown;
  result?: {
    response?: {
      ResponseBase?: {
        Data?: string | null;
        Log?: string;
      };
      Data?: string | null;
      Log?: string;
    };
  };
  error?: { code?: number; message?: string; data?: string };
}

function toBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function fromBase64(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// qeval wraps string results as ("..." string). Unwrap the Gno string literal
// so the JSON payload can be parsed.
function unwrapGnoString(raw: string): string {
  const suffix = '" string)';
  if (!raw.startsWith('("') || !raw.endsWith(suffix)) {
    throw new Error(`Unexpected Gno value: ${raw.slice(0, 160)}`);
  }
  const literal = raw.slice(2, raw.length - suffix.length);
  return JSON.parse(`"${literal}"`) as string;
}

export async function queryEval<T>(expression: string): Promise<T> {
  const response = await fetch(config.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "bench-web",
      method: "abci_query",
      params: ["vm/qeval", toBase64(expression), "0", false],
    }),
  });

  if (!response.ok) {
    throw new Error(`RPC request failed with status ${response.status}`);
  }

  const payload = (await response.json()) as JsonRpcResponse;
  if (payload.error) {
    throw new Error(payload.error.message || payload.error.data || "RPC error");
  }

  const rpcResponse = payload.result?.response;
  const base = rpcResponse?.ResponseBase || rpcResponse;
  const log = base?.Log || "";
  if (log) {
    throw new Error(log);
  }
  const data = base?.Data;
  if (!data) {
    throw new Error("Empty query response");
  }

  const raw = fromBase64(data);
  let inner: string;
  try {
    inner = unwrapGnoString(raw);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Cannot read Gno value");
  }

  try {
    return JSON.parse(inner) as T;
  } catch {
    throw new Error(`Invalid JSON from realm: ${inner.slice(0, 160)}`);
  }
}

export async function fetchJobs(offset = 0, limit = 100): Promise<JobsPage> {
  return queryEval<JobsPage>(`${config.realmPath}.JobsJSON(${offset}, ${limit})`);
}

interface JobError {
  error: string;
}

export async function fetchJob(id: number): Promise<Job | null> {
  const result = await queryEval<Job | JobError>(`${config.realmPath}.JobJSON(${id})`);
  if ("error" in result) {
    return null;
  }
  return result;
}

export async function fetchBids(
  jobID: number,
  offset = 0,
  limit = 100,
): Promise<BidsPage> {
  return queryEval<BidsPage>(
    `${config.realmPath}.BidsJSON(${jobID}, ${offset}, ${limit})`,
  );
}

export async function fetchProfile(
  address: string,
  offset = 0,
  limit = 100,
): Promise<ProfilePage> {
  if (!/^g1[a-z0-9]{30,60}$/.test(address)) {
    throw new Error("Invalid address");
  }
  return queryEval<ProfilePage>(
    `${config.realmPath}.ProfileJSON(address("${address}"), ${offset}, ${limit})`,
  );
}

export async function fetchStats(): Promise<MarketStats> {
  return queryEval<MarketStats>(`${config.realmPath}.StatsJSON()`);
}

export async function fetchThread(jobID: number): Promise<ThreadPage> {
  return queryEval<ThreadPage>(`${config.realmPath}.ThreadJSON(${jobID})`);
}

export async function fetchFreelancers(
  offset = 0,
  limit = 100,
): Promise<ProfilesPage> {
  return queryEval<ProfilesPage>(
    `${config.realmPath}.FreelancersJSON(${offset}, ${limit})`,
  );
}

export async function fetchBidsByAddress(
  address: string,
  offset = 0,
  limit = 100,
): Promise<BidsByAddressPage> {
  if (!/^g1[a-z0-9]{30,60}$/.test(address)) {
    throw new Error("Invalid address");
  }
  return queryEval<BidsByAddressPage>(
    `${config.realmPath}.BidsByAddressJSON(address("${address}"), ${offset}, ${limit})`,
  );
}
