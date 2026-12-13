import { config } from "../config";
import { fetchBrief, publishBrief, sha256Hex } from "./brief";
import type { AdenaSignDataProof } from "./adena";

// Thread messages are plain text stored off chain and committed on chain by
// hash. Each message names the hash of its predecessor, so one anchored head
// commits to the whole history before it.

export const THREAD_PURPOSE = "bench/thread";
export const GENESIS_PREV = "0".repeat(64);
export const MAX_THREAD_DEPTH = 200;
export const MAX_SIGNED_BYTES = 4096;

const HEADER = "Bench thread message";

export interface ParsedThreadText {
  jobID: number;
  prev: string;
  body: string;
}

export interface ThreadMessage {
  hash: string;
  prev: string;
  body: string;
  signer: string;
  text: string;
  proof: AdenaSignDataProof;
  verified: boolean;
  verifyError: string | null;
}

// buildThreadText returns the exact text the wallet shows and the user signs.
// The job ID and predecessor hash are inside the signed text so a message
// cannot be replayed into another job or another position in a thread.
export function buildThreadText(jobID: number, prev: string, body: string): string {
  return `${HEADER}\nJob: ${jobID}\nPrev: ${prev}\n\n${body}`;
}

// normalizeBody makes user input acceptable to the wallet: line endings become
// LF, and control characters the signer refuses are rejected with a message.
export function normalizeBody(body: string): { body: string; error: string | null } {
  const normalized = body.replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return { body: "", error: "Write a message first." };
  }
  const bad = normalized.match(/[\u0000-\u0008\u000B-\u001F\u2028\u2029]/);
  if (bad) {
    const code = bad[0].codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0");
    return { body: normalized, error: `The message contains U+${code}, which the signer refuses. Remove it and try again.` };
  }
  return { body: normalized, error: null };
}

export function parseThreadText(text: string): ParsedThreadText {
  const separator = text.indexOf("\n\n");
  if (separator < 0) {
    throw new Error("Malformed thread message: missing the body separator.");
  }
  const header = text.slice(0, separator).split("\n");
  const body = text.slice(separator + 2);
  if (header[0] !== HEADER) {
    throw new Error("Malformed thread message: unknown header.");
  }
  const job = header[1]?.match(/^Job: (\d+)$/);
  const prev = header[2]?.match(/^Prev: ([0-9a-f]{64})$/);
  if (!job || !prev) {
    throw new Error("Malformed thread message: bad job or predecessor.");
  }
  return { jobID: Number(job[1]), prev: prev[1], body };
}

function messageFromProof(proof: AdenaSignDataProof): { text: string; signer: string } {
  const msg = proof.signed?.msgs?.[0];
  if (!msg || msg.type !== "sign/MsgSignData") {
    throw new Error("Stored proof is not a sign-data document.");
  }
  if (msg.value.purpose !== THREAD_PURPOSE) {
    throw new Error("Stored proof was signed for a different purpose.");
  }
  return { text: msg.value.data, signer: msg.value.signer };
}

// verifyMessage checks the signature against the exact signed text. The SDK
// pins the chain, the site origin, the purpose and the signer.
async function verifyMessage(proof: AdenaSignDataProof, text: string, signer: string): Promise<{ verified: boolean; error: string | null }> {
  try {
    const { checkArbitrarySignature } = await import("@adena-wallet/sdk");
    const result = await checkArbitrarySignature(proof, {
      signer,
      chainId: config.chainId,
      origin: window.location.origin,
      purpose: THREAD_PURPOSE,
      data: text,
    });
    if (result.valid) {
      return { verified: true, error: null };
    }
    return { verified: false, error: result.error ?? "Signature check failed." };
  } catch (caught) {
    return {
      verified: false,
      error: caught instanceof Error ? caught.message : String(caught),
    };
  }
}

// loadThread walks the hash chain from head back to the genesis hash, fetching
// and verifying every message. The result is chronological.
export async function loadThread(jobID: number, head: string): Promise<ThreadMessage[]> {
  const messages: ThreadMessage[] = [];
  const seen = new Set<string>();
  let cursor = head;
  while (cursor !== GENESIS_PREV) {
    if (seen.has(cursor)) {
      throw new Error("The thread chain contains a cycle.");
    }
    if (messages.length >= MAX_THREAD_DEPTH) {
      throw new Error(`The thread is longer than ${MAX_THREAD_DEPTH} messages.`);
    }
    seen.add(cursor);

    const fetched = await fetchBrief(cursor);
    let proof: AdenaSignDataProof;
    try {
      proof = JSON.parse(fetched.text) as AdenaSignDataProof;
    } catch {
      throw new Error(`Message ${cursor.slice(0, 12)}... is not valid JSON.`);
    }
    const { text, signer } = messageFromProof(proof);
    const parsed = parseThreadText(text);
    if (parsed.jobID !== jobID) {
      throw new Error("A message in the chain belongs to a different job.");
    }
    const check = await verifyMessage(proof, text, signer);
    messages.push({
      hash: cursor,
      prev: parsed.prev,
      body: parsed.body,
      signer,
      text,
      proof,
      verified: check.verified,
      verifyError: check.error,
    });
    cursor = parsed.prev;
  }
  return messages.reverse();
}

// signThreadMessage asks the wallet to sign the exact message text. Nothing is
// broadcast: the proof is stored off chain next to the message.
export async function signThreadMessage(text: string): Promise<AdenaSignDataProof> {
  const { signArbitrary } = await import("./adena");
  return signArbitrary(text, THREAD_PURPOSE);
}

// publishThreadMessage stores the signed proof in the brief store and returns
// the blob hash. The caller anchors that hash on chain.
export async function publishThreadMessage(proof: AdenaSignDataProof): Promise<string> {
  const blob = JSON.stringify(proof);
  const hash = await sha256Hex(blob);
  await publishBrief(blob, hash);
  return hash;
}
