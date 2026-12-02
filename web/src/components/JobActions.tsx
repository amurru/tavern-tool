import { useState } from "react";
import { callRealm } from "../lib/adena";
import { bondFor, formatGnot, isHex64, parseGnot } from "../lib/format";
import { useTx } from "../lib/useTx";
import type { Bid, Job } from "../types";
import { useWallet } from "../WalletContext";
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
  const [planHash, setPlanHash] = useState("");
  const [deliverableHash, setDeliverableHash] = useState("");
  const [reasonHash, setReasonHash] = useState("");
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

  async function submitBid() {
    const parsed = parseGnot(amount);
    if (parsed === null) {
      setFormError("Enter a positive bid amount in GNOT.");
      return;
    }
    if (!isHex64(planHash)) {
      setFormError("Plan hash must be 64 lowercase hex characters.");
      return;
    }
    const bond = bondFor(parsed);
    await act(
      "SubmitBid",
      [job.id, parsed, planHash.trim()],
      bond,
      () => {
        setAmount("");
        setPlanHash("");
      },
    );
  }

  async function submitWork() {
    if (!isHex64(deliverableHash)) {
      setFormError("Deliverable hash must be 64 lowercase hex characters.");
      return;
    }
    await act("SubmitWork", [job.id, deliverableHash.trim()], 0, () =>
      setDeliverableHash(""),
    );
  }

  async function rejectWork() {
    if (!isHex64(reasonHash)) {
      setFormError("Reason hash must be 64 lowercase hex characters.");
      return;
    }
    await act("RejectWork", [job.id, reasonHash.trim()], 0, () => setReasonHash(""));
  }

  async function raiseDispute() {
    if (!isHex64(reasonHash)) {
      setFormError("Reason hash must be 64 lowercase hex characters.");
      return;
    }
    await act("RaiseDispute", [job.id, reasonHash.trim()], 0, () => setReasonHash(""));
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

      {formError ? (
        <div className="notice notice-error" role="alert">
          {formError}
        </div>
      ) : null}

      {job.state === "open" ? (
        <div className="action-stack">
          {!isClient && !myActiveBid ? (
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
                <label className="field">
                  <span>Plan hash (64 hex)</span>
                  <input
                    value={planHash}
                    onChange={(event) => setPlanHash(event.target.value)}
                    placeholder="Commit to your plan"
                  />
                </label>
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
                Use a repository commit hash, file hash or any 64-character
                lowercase hex digest.
              </p>
              <label className="field">
                <span>Deliverable hash</span>
                <input
                  value={deliverableHash}
                  onChange={(event) => setDeliverableHash(event.target.value)}
                  placeholder="dddd...64 characters"
                />
              </label>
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
              <label className="field">
                <span>Reason hash (64 hex)</span>
                <input
                  value={reasonHash}
                  onChange={(event) => setReasonHash(event.target.value)}
                  placeholder="eeee...64 characters"
                />
              </label>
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
                <label className="field">
                  <span>Reason hash (64 hex)</span>
                  <input
                    value={reasonHash}
                    onChange={(event) => setReasonHash(event.target.value)}
                    placeholder="eeee...64 characters"
                  />
                </label>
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
              <label className="field">
                <span>Reason hash (64 hex)</span>
                <input
                  value={reasonHash}
                  onChange={(event) => setReasonHash(event.target.value)}
                  placeholder="eeee...64 characters"
                />
              </label>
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
