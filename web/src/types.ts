export type JobState =
  | "open"
  | "assigned"
  | "submitted"
  | "completed"
  | "disputed"
  | "cancelled"
  | "abandoned"
  | "unknown";

export interface Job {
  id: number;
  client: string;
  title: string;
  descriptionHash: string;
  category: string;
  skills: string;
  budget: number;
  escrow: number;
  bidDeadlineHeight: number;
  deliveryDeadline: number;
  deliveryWindowBlocks: number;
  reviewWindowBlocks: number;
  submittedHeight: number;
  reviewDeadline: number;
  deliverableHash: string;
  arbiter: string;
  state: JobState;
  acceptedBidID: number;
  createdHeight: number;
  disputeDeadline: number;
  disputeReasonHash: string;
}

export type BidState = "active" | "accepted" | "rejected" | "withdrawn" | "unknown";

export interface Bid {
  id: number;
  jobID: number;
  freelancer: string;
  amount: number;
  bond: number;
  planHash: string;
  state: BidState;
  createdHeight: number;
}

export type WorkOutcome =
  | "completed"
  | "completed_by_timeout"
  | "abandoned"
  | "disputed"
  | "dispute_timeout"
  | "unknown";

export interface WorkRecord {
  jobID: number;
  client: string;
  freelancer: string;
  amount: number;
  deliverableHash: string;
  completedHeight: number;
  outcome: WorkOutcome;
  late: boolean;
  role: "client" | "freelancer";
}

export interface JobsPage {
  jobs: Job[];
  offset: number;
  limit: number;
  total: number;
}

export interface BidsPage {
  jobID: number;
  bids: Bid[];
  offset: number;
  limit: number;
  total: number;
}

export interface BidsByAddressPage {
  address: string;
  bids: Bid[];
  offset: number;
  limit: number;
  total: number;
}

export interface ProfileStats {
  clientJobs: number;
  clientPaid: number;
  freelancerJobs: number;
  freelancerEarned: number;
  freelancerLate: number;
  disputes: number;
}

export interface UserProfile {
  address: string;
  name: string;
  bio: string;
  skills: string;
  rate: number;
  available: boolean;
  updatedHeight: number;
}

export interface ProfilesPage {
  profiles: UserProfile[];
  offset: number;
  limit: number;
  total: number;
}

export interface ProfilePage {
  address: string;
  profile: UserProfile;
  records: WorkRecord[];
  stats: ProfileStats;
  offset: number;
  limit: number;
  total: number;
}

export interface ThreadAnchor {
  head: string;
  by: string;
  height: number;
}

export interface ThreadPage {
  jobID: number;
  anchors: ThreadAnchor[];
  total: number;
}

export interface MarketStats {
  jobsPosted: number;
  jobsCompleted: number;
  jobsDisputed: number;
  jobsAbandoned: number;
  jobsCancelled: number;
  openJobs: number;
  totalPaid: number;
  totalBondForfeited: number;
}

export interface TransactionResult {
  hash: string;
  height: string;
}
