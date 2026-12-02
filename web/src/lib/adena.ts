import { config } from "../config";
import type { TransactionResult } from "../types";

export interface AdenaAccount {
  address: string;
  coins: string;
  chainId: string;
  status: string;
  accountNumber?: string;
  sequence?: string;
}

interface AdenaResponse<T> {
  code: number;
  status: string;
  type: string;
  message?: string;
  data?: T;
}

interface AdenaTransactionData {
  hash?: string;
  height?: string;
}

interface AdenaMessage {
  type: string;
  value: Record<string, unknown>;
}

interface AdenaTransaction {
  messages: AdenaMessage[];
  memo?: string;
  networkInfo?: { chainId: string; rpcUrl: string };
}

interface AdenaAPI {
  AddEstablish(name: string, chainIds?: string | string[]): Promise<AdenaResponse<unknown>>;
  GetAccount(): Promise<AdenaResponse<AdenaAccount>>;
  DoContract(
    transaction: AdenaTransaction,
    options?: { withNotification?: boolean; isVisibleResult?: boolean },
  ): Promise<AdenaResponse<AdenaTransactionData>>;
}

declare global {
  interface Window {
    adena?: AdenaAPI;
  }
}

export function hasAdena(): boolean {
  return typeof window !== "undefined" && Boolean(window.adena);
}

export async function getAdenaAccount(): Promise<AdenaAccount | null> {
  if (!window.adena) {
    return null;
  }
  try {
    const response = await window.adena.GetAccount();
    if (response.code === 0 && response.data) {
      return response.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function connectAdena(): Promise<AdenaAccount> {
  if (!window.adena) {
    throw new Error(
      "Adena is not installed. Install the Adena wallet extension, then reload this page.",
    );
  }

  let establish: AdenaResponse<unknown>;
  try {
    establish = await window.adena.AddEstablish("Bench");
  } catch (error) {
    throw new Error(
      error instanceof Error ? error.message : "Could not connect to Adena",
    );
  }

  if (establish.code !== 0 && establish.type !== "ALREADY_CONNECTED") {
    throw new Error(establish.message || "Adena rejected the connection");
  }

  const account = await getAdenaAccount();
  if (!account) {
    throw new Error("Adena connected but did not return an account");
  }
  return account;
}

interface CallOptions {
  fn: string;
  args: (string | number)[];
  sendUgnot?: number;
}

export async function callRealm({
  fn,
  args,
  sendUgnot = 0,
}: CallOptions): Promise<TransactionResult> {
  if (!window.adena) {
    throw new Error("Adena is not installed");
  }
  const account = await getAdenaAccount();
  if (!account) {
    throw new Error("Connect an Adena account first");
  }

  const send = sendUgnot > 0 ? `${Math.floor(sendUgnot)}ugnot` : "";
  let response: AdenaResponse<AdenaTransactionData>;
  try {
    response = await window.adena.DoContract(
      {
        messages: [
          {
            type: "/vm.m_call",
            value: {
              caller: account.address,
              send,
              pkg_path: config.realmPath,
              func: fn,
              args: args.map((arg) => String(arg)),
            },
          },
        ],
        memo: `Bench: ${fn}`,
        networkInfo: { chainId: config.chainId, rpcUrl: config.rpcUrl },
      },
      { withNotification: false, isVisibleResult: true },
    );
  } catch (error) {
    throw new Error(
      error instanceof Error ? error.message : "The wallet could not send the transaction",
    );
  }

  if (response.code !== 0 || response.status !== "success") {
    throw new Error(response.message || `${fn} failed`);
  }
  const hash = response.data?.hash || "";
  if (!hash) {
    throw new Error("Transaction succeeded but Adena returned no hash");
  }
  return { hash, height: response.data?.height || "" };
}
