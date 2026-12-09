import { useState } from "react";
import { callRealm } from "../lib/adena";
import { heightEta } from "../lib/clock";
import { bondFor, formatGnot, isHex64, parseGnot, shortAddress } from "../lib/format";
import { useChainClock } from "../lib/useChainClock";
import { useHashedField } from "../lib/useHashedField";
import { useTx } from "../lib/useTx";
import type { Bid, Job } from "../types";
import { useWallet } from "../WalletContext";
import { HashField } from "./HashField";
import { TxStatus } from "./TxStatus";

interface JobActionsProps {
  job: Job;
  bids: Bid[];
  onDone: () => void;
}

export function JobActions({ job, bids, onDone }: JobActionsProps) {
  const { address } = useWallet();
  const tx = useTx();

  const acceptedBid = bids.find((bid) => bid.id === job.acceptedBidID) ?? null;
  const isClient = Boolean(address) && address === job.client;
  const isFreelancer = Boolean(address) && acceptedBid?.freelancer === address;
  const isArbiter = Boolean(address) && address === job.arbiter;
  const myActiveBid = address
    ? bids.find((bid) => bid.freelancer === address && bid.state === "active")
    : undefined;

  const [amount, setAmount] = useState("");
  const clock = useChainClock();
  const biddingClosed = clock ? clock.height >= job.bidDeadlineHeight : false;
  const planField = useHashedField();
  const deliverableField = useHashedField();
  const reasonField = useHashedField();
  const [bps, setBps] = useState("5000");
  const [bondToClient, setBondToClient] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function act(
    fn: string,
    args: (string | number)[],
    sendUgnot = 0,
    after?: () => void,
  ) {
    setFormError(null);
    const result = await tx.run(() =>
      callRealm({ fn, args, sendUgnot }),
    );
    if (result) {
      after?.();
      onDone();
    }
  }

  async function pinOrReport(field: ReturnType<typeof useHashedField>): Promise<boolean> {
    try {
      await field.publish();
      return true;
    } catch (caught) {
      setFormError(
        caught instanceof Error ? caught.message : "Could not publish the text.",
      );
      return false;
    }
  }

  async function submitBid() {
    const parsed = parseGnot(amount);
    if (parsed === null) {
      setFormError("Enter a positive bid amount in GNOT.");
      return;
    }
    if (!isHex64(planField.value)) {
      setFormError("Write your plan or enter a 64-character hex hash.");
      return;
    }
    const bond = bondFor(parsed);
    if (!(await pinOrReport(planField))) {
      return;
    }
    await act(
      "SubmitBid",
      [job.id, parsed, planField.value],
      bond,
      () => {
        setAmount("");
        planField.reset();
      },
    );
  }

  async function submitWork() {
    if (!isHex64(deliverableField.value)) {
      setFormError("Describe the deliverable or enter a 64-character hex hash.");
      return;
    }
    if (!(await pinOrReport(deliverableField))) {
      return;
    }
    await act("SubmitWork", [job.id, deliverableField.value], 0, () =>
      deliverableField.reset(),
    );
  }

  async function rejectWork() {
    if (!isHex64(reasonField.value)) {
      setFormError("Explain the rejection or enter a 64-character hex hash.");
      return;
    }
    if (!(await pinOrReport(reasonField))) {
      return;
    }
    await act("RejectWork", [job.id, reasonField.value], 0, () => reasonField.reset());
  }

  async function raiseDispute() {
    if (!isHex64(reasonField.value)) {
      setFormError("Explain the dispute or enter a 64-character hex hash.");
      return;
    }
    if (!(await pinOrReport(reasonField))) {
      return;
    }
    await act("RaiseDispute", [job.id, reasonField.value], 0, () => reasonField.reset());
  }

  async function resolveDispute() {
    const parsed = Number(bps);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
      setFormError("Client share must be a whole number from 0 to 10000.");
      return;
    }
    await act("ResolveDispute", [job.id, parsed, bondToClient ? "true" : "false"]);
  }

  if (
    job.state === "completed" ||
    job.state === "cancelled" ||
    job.state === "abandoned"
  ) {
    return (
      <div className="action-panel">
        <h3>Job settled</h3>
        <p className="muted">
          This job has no further actions. The work record, if any, is visible on
          the profile.
        </p>
      </div>
    );
  }

  if (!address) {
    return (
      <div className="action-panel">
        <h3>Act on this job</h3>
        <p>Connect Adena to bid, deliver, approve or arbitrate.</p>
      </div>
    );
  }

  if (
    !isClient &&
    !isFreelancer &&
    !isArbiter &&
    job.state !== "open" &&
    job.state !== "disputed"
  ) {
    return (
      <div className="action-panel">
        <h3>Your role</h3>
        <p>You are a spectator on this job. No actions are available for this address.</p>
      </div>
    );
  }

  return (
    <div className="action-panel">
      <div className="action-heading">
        <h3>Actions</h3>
        <div className="role-row">
          {isClient ? <span className="role role-client">You are the client</span> : null}
          {isFreelancer ? (
            <span className="role role-freelancer">You are the freelancer</span>
          ) : null}
          {isArbiter ? <span className="role role-arbiter">You are the arbiter</span> : null}
        </div>
      </div>

      {(() => {
        const height =
          job.state === "open"
            ? job.bidDeadlineHeight
            : job.state === "assigned"
              ? job.deliveryDeadline
              : job.state === "submitted"
                ? job.reviewDeadline
                : job.state === "disputed"
                  ? job.disputeDeadline
                  : 0;
        if (height <= 0) {
          return null;
        }
        const eta = heightEta(height, clock);
        return (
          <p className="muted small">
            Current deadline: height {height}
            {eta ? ` (${eta})` : ""}
          </p>
        );
      })()}

      {formError ? (
        <div className="notice notice-error" role="alert">
          {formError}
        </div>
      ) : null}

      {job.state === "open" ? (
        <div className="action-stack">
          {!isClient && !myActiveBid && !biddingClosed ? (
            <form
              className="action-form"
              onSubmit={(event) => {
                event.preventDefault();
                void submitBid();
              }}
            >
              <h4>Place a bonded bid</h4>
              <p className="muted">
                The bond is 10 percent of the bid, with a 1 GNOT minimum. It is
                refunded when you lose or withdraw before acceptance.
              </p>
              <p className="muted small">
                Arbiter for this job:{" "}
                <code title={job.arbiter}>{shortAddress(job.arbiter)}</code>, chosen
                by the client. Check their record before you bid.
              </p>
              <div className="form-grid">
                <label className="field">
                  <span>Bid amount (GNOT)</span>
                  <input
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="18"
                  />
                </label>
                <HashField
                  label="Plan"
                  field={planField}
                  textPlaceholder="What you will build, how, and in what order"
                />
              </div>
              {amount && parseGnot(amount) !== null ? (
                <p className="muted">
                  Bond attached: {formatGnot(bondFor(parseGnot(amount) as number))}
                </p>
              ) : null}
              <button className="button button-primary" type="submit" disabled={tx.state.status === "pending"}>
                Submit bid
              </button>
            </form>
          ) : isClient ? (
            <div className="action-row">
              <p className="muted">
                You posted this job. Cancel it to refund your escrow and every
                active bond.
              </p>
              <button
                className="button button-danger"
                type="button"
                onClick={() => void act("CancelJob", [job.id])}
                disabled={tx.state.status === "pending"}
              >
                Cancel job
              </button>
            </div>
          ) : null}

          {biddingClosed && !isClient ? (
            <p className="muted">
              Bidding closed at height {job.bidDeadlineHeight}. The client can
              still accept an existing bid.
            </p>
          ) : null}

          {myActiveBid ? (
            <div className="action-row">
              <p className="muted">
                Your active bid is {formatGnot(myActiveBid.amount)} with a{" "}
                {formatGnot(myActiveBid.bond)} bond.
              </p>
              <button
                className="button button-quiet"
                type="button"
                onClick={() => void act("WithdrawBid", [myActiveBid.id])}
                disabled={tx.state.status === "pending"}
              >
                Withdraw bid
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {job.state === "assigned" ? (
        <div className="action-stack">
          {isFreelancer ? (
            <form
              className="action-form"
              onSubmit={(event) => {
                event.preventDefault();
                void submitWork();
              }}
            >
              <h4>Submit the deliverable</h4>
              <p className="muted">
                Describe what you delivered, or paste a repository commit or file
                hash. The text is pinned to IPFS; only its fingerprint goes on
                chain.
              </p>
              <HashField
                label="Deliverable"
                field={deliverableField}
                rows={4}
                textPlaceholder="What was delivered, where to find it, and how to verify it"
              />
              <button className="button button-primary" type="submit" disabled={tx.state.status === "pending"}>
                Submit work
              </button>
            </form>
          ) : null}

          {isClient ? (
            <div className="action-row">
              <p className="muted">
                If the freelancer misses the delivery deadline, you can claim
                abandonment and recover the escrow and bond.
              </p>
              <button
                className="button button-danger"
                type="button"
                onClick={() => void act("ClaimAbandonment", [job.id])}
                disabled={tx.state.status === "pending"}
              >
                Claim abandonment
              </button>
            </div>
          ) : null}

          {isClient || isFreelancer ? (
            <form
              className="action-form"
              onSubmit={(event) => {
                event.preventDefault();
                void raiseDispute();
              }}
            >
              <h4>Raise a dispute</h4>
              <p className="muted">
                The named arbiter decides the escrow split before the dispute
                deadline.
              </p>
              <HashField
                label="Reason"
                field={reasonField}
                textPlaceholder="What went wrong and what outcome you expect"
              />
              <button className="button button-quiet" type="submit" disabled={tx.state.status === "pending"}>
                Raise dispute
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      {job.state === "submitted" ? (
        <div className="action-stack">
          {isClient ? (
            <>
              <div className="action-row">
                <p className="muted">
                  Approve to pay the accepted bid, refund the unused escrow and
                  return the bond.
                </p>
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => void act("ApproveWork", [job.id])}
                  disabled={tx.state.status === "pending"}
                >
                  Approve work
                </button>
              </div>
              <form
                className="action-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void rejectWork();
                }}
              >
                <h4>Reject the submission</h4>
                <HashField
                  label="Reason"
                  field={reasonField}
                  textPlaceholder="Why the work does not meet the brief"
                />
                <button className="button button-danger" type="submit" disabled={tx.state.status === "pending"}>
                  Reject and dispute
                </button>
              </form>
            </>
          ) : null}

          {isFreelancer ? (
            <div className="action-row">
              <p className="muted">
                If the client does not respond before the review deadline, claim
                the timeout.
              </p>
              <button
                className="button button-primary"
                type="button"
                onClick={() => void act("ClaimReviewTimeout", [job.id])}
                disabled={tx.state.status === "pending"}
              >
                Claim review timeout
              </button>
            </div>
          ) : null}

          {isClient || isFreelancer ? (
            <form
              className="action-form"
              onSubmit={(event) => {
                event.preventDefault();
                void raiseDispute();
              }}
            >
              <h4>Raise a dispute</h4>
              <HashField
                label="Reason"
                field={reasonField}
                textPlaceholder="What went wrong and what outcome you expect"
              />
              <button className="button button-quiet" type="submit" disabled={tx.state.status === "pending"}>
                Raise dispute
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      {job.state === "disputed" ? (
        <div className="action-stack">
          {isArbiter ? (
            <form
              className="action-form"
              onSubmit={(event) => {
                event.preventDefault();
                void resolveDispute();
              }}
            >
              <h4>Resolve as arbiter</h4>
              <p className="muted">
                The client share is in basis points. The freelancer receives the
                remainder of the escrow. The bond goes to the freelancer unless
                you forfeit it to the client.
              </p>
              <div className="form-grid">
                <label className="field">
                  <span>Client share (0 to 10000 bps)</span>
                  <input
                    inputMode="numeric"
                    value={bps}
                    onChange={(event) => setBps(event.target.value)}
                  />
                </label>
                <label className="field field-check">
                  <input
                    type="checkbox"
                    checked={bondToClient}
                    onChange={(event) => setBondToClient(event.target.checked)}
                  />
                  <span>Send the bond to the client</span>
                </label>
              </div>
              <button className="button button-primary" type="submit" disabled={tx.state.status === "pending"}>
                Resolve dispute
              </button>
            </form>
          ) : null}

          <div className="action-row">
            <p className="muted">
              Anyone can settle the 50/50 fallback after the dispute deadline.
            </p>
            <button
              className="button button-quiet"
              type="button"
              onClick={() => void act("ResolveDisputeTimeout", [job.id])}
              disabled={tx.state.status === "pending"}
            >
              Resolve timeout
            </button>
          </div>
        </div>
      ) : null}

      <TxStatus state={tx.state} />
    </div>
  );
}
