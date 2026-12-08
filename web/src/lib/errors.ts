// friendlyError rewrites raw realm panic strings into a sentence a user can
// act on. Unknown messages pass through unchanged.
const ERROR_MESSAGES: [RegExp, string][] = [
  [/bid deadline has passed/i, "Bidding has closed for this job."],
  [/bid exceeds job budget/i, "Your bid is higher than the job budget."],
  [/caller already has an active bid/i, "You already have an active bid on this job."],
  [/job has reached the bid limit/i, "This job has reached its bid limit."],
  [/client cannot bid on own job/i, "You cannot bid on your own job."],
  [/caller is not authorized/i, "This wallet is not allowed to do that on this job."],
  [/attached coins do not match/i, "The amount sent does not match what this action requires."],
  [/deadline has not passed/i, "That deadline has not passed yet."],
  [/dispute deadline has passed/i, "The dispute window has closed."],
  [/job is not open/i, "This job is no longer open."],
  [/job is not assigned/i, "This job is not assigned to a freelancer."],
  [/job is not submitted/i, "No work has been submitted on this job."],
  [/job is not disputed/i, "This job is not in dispute."],
  [/job cannot be disputed/i, "This job cannot be disputed in its current state."],
  [/bid is not active/i, "That bid is no longer active."],
  [/arbiter conflicts/i, "The arbiter cannot be the winning freelancer."],
  [/invalid arbiter/i, "That arbiter address is not valid for this job."],
  [/hash must be 64 lowercase hex/i, "The fingerprint must be 64 lowercase hex characters."],
  [/client share must be 0\.\.10000/i, "The client share must be between 0 and 10000 basis points."],
  [/insufficient/i, "The realm does not hold enough funds for this action."],
  [/realm handle is not current/i, "The realm rejected the call context. Reload and try again."],
  [/caller must be a direct user call/i, "This action must be signed directly by your wallet."],
  [/height overflow/i, "The configured deadline is out of range."],
];

export function friendlyError(message: string | undefined): string | undefined {
  if (!message) {
    return message;
  }
  for (const [pattern, friendly] of ERROR_MESSAGES) {
    if (pattern.test(message)) {
      return friendly;
    }
  }
  return message;
}
