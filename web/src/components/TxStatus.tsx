import { txExplorerUrl } from "../config";
import type { TxState } from "../lib/useTx";

export function TxStatus({ state }: { state: TxState }) {
  if (state.status === "idle") {
    return null;
  }
  if (state.status === "pending") {
    return (
      <div className="tx-status tx-pending" role="status">
        <span className="spinner" aria-hidden="true" />
        Waiting for wallet approval and confirmation...
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="tx-status tx-error" role="alert">
        {state.message || "Transaction failed"}
      </div>
    );
  }
  return (
    <div className="tx-status tx-success" role="status">
      <span>Transaction confirmed.</span>
      {state.hash ? (
        <a href={txExplorerUrl(state.hash)} target="_blank" rel="noreferrer">
          View on GnoScan
        </a>
      ) : null}
    </div>
  );
}
