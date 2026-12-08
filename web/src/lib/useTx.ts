import { useCallback, useState } from "react";
import type { TransactionResult } from "../types";
import { friendlyError } from "./errors";

export type TxStatus = "idle" | "pending" | "success" | "error";

export interface TxState {
  status: TxStatus;
  message?: string;
  hash?: string;
  height?: string;
}

export function useTx() {
  const [state, setState] = useState<TxState>({ status: "idle" });

  const run = useCallback(
    async (action: () => Promise<TransactionResult>): Promise<TransactionResult | null> => {
      setState({ status: "pending" });
      try {
        const result = await action();
        setState({
          status: "success",
          hash: result.hash,
          height: result.height,
          message: "Transaction confirmed",
        });
        return result;
      } catch (error) {
        setState({
          status: "error",
          message: friendlyError(
            error instanceof Error ? error.message : "Transaction failed",
          ),
        });
        return null;
      }
    },
    [],
  );

  const reset = useCallback(() => setState({ status: "idle" }), []);

  return { state, run, reset };
}
