import type { Job } from "../types";

export interface JobDeadline {
  label: string;
  height: number;
}

// activeDeadline returns the one deadline that matters for the current state.
// Historical heights live in the job timeline instead.
export function activeDeadline(job: Job): JobDeadline | null {
  switch (job.state) {
    case "open":
      return { label: "Bid deadline", height: job.bidDeadlineHeight };
    case "assigned":
      return { label: "Delivery deadline", height: job.deliveryDeadline };
    case "submitted":
      return { label: "Review deadline", height: job.reviewDeadline };
    case "disputed":
      return { label: "Dispute deadline", height: job.disputeDeadline };
    default:
      return null;
  }
}
