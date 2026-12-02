import { stateLabel } from "../lib/format";
import type { JobState } from "../types";

export function StatusBadge({ state }: { state: JobState }) {
  return <span className={`badge badge-${state}`}>{stateLabel(state)}</span>;
}
