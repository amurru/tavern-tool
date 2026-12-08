const UGNOT_PER_GNOT = 1_000_000;
export const MAX_BUDGET_UGNOT = 1_000_000_000_000_000;
export const MAX_WINDOW_BLOCKS = 100_000;
export const MIN_BOND_UGNOT = 1_000_000;

export function formatGnot(ugnot: number): string {
  if (!Number.isFinite(ugnot) || ugnot <= 0) {
    return "0 GNOT";
  }
  const whole = Math.floor(ugnot / UGNOT_PER_GNOT);
  const fraction = ugnot % UGNOT_PER_GNOT;
  const wholeText = whole.toLocaleString("en-US");
  if (fraction === 0) {
    return `${wholeText} GNOT`;
  }
  const fractionText = String(fraction).padStart(6, "0").replace(/0+$/, "");
  return `${wholeText}.${fractionText} GNOT`;
}

// parseGnot converts a decimal GNOT string to integer ugnot without using
// floating point for the conversion. Returns null for invalid input.
export function parseGnot(input: string): number | null {
  const clean = input.trim();
  if (!/^\d+(\.\d{0,6})?$/.test(clean)) {
    return null;
  }
  const [wholePart, fractionPart = ""] = clean.split(".");
  const whole = Number(wholePart);
  if (!Number.isSafeInteger(whole) || whole > 1_000_000_000) {
    return null;
  }
  const fraction = Number((fractionPart + "000000").slice(0, 6));
  const value = whole * UGNOT_PER_GNOT + fraction;
  if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_BUDGET_UGNOT) {
    return null;
  }
  return value;
}

export function bondFor(amountUgnot: number): number {
  const bond = Math.floor(amountUgnot / 10);
  return bond < MIN_BOND_UGNOT ? MIN_BOND_UGNOT : bond;
}

export function shortAddress(address: string): string {
  if (address.length <= 14) {
    return address;
  }
  return `${address.slice(0, 8)}...${address.slice(-4)}`;
}

export function shortHash(hash: string): string {
  if (!hash) {
    return "none";
  }
  return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
}

// safeHttpUrl returns the value only when it is an absolute http(s) URL, so a
// server-provided string can never become a script: or data: link.
export function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isHex64(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value.trim());
}

export function isAddress(value: string): boolean {
  return /^g1[a-z0-9]{30,60}$/.test(value.trim());
}

export function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function splitSkills(skills: string): string[] {
  return skills
    .split(/[, ]+/)
    .map((skill) => skill.trim())
    .filter(Boolean);
}

export function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case "completed":
      return "Completed";
    case "completed_by_timeout":
      return "Completed by review timeout";
    case "abandoned":
      return "Abandoned";
    case "disputed":
      return "Resolved by arbiter";
    case "dispute_timeout":
      return "Resolved by dispute timeout";
    default:
      return outcome;
  }
}

export function stateLabel(state: string): string {
  switch (state) {
    case "open":
      return "Open for bids";
    case "assigned":
      return "Assigned";
    case "submitted":
      return "Submitted";
    case "completed":
      return "Completed";
    case "disputed":
      return "Disputed";
    case "cancelled":
      return "Cancelled";
    case "abandoned":
      return "Abandoned";
    default:
      return "Unknown";
  }
}

