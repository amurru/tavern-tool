import { config } from "../config";
import type { TransactionResult } from "../types";
import type { SignedArbitraryData } from "@adena-wallet/sdk";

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

export interface AdenaSignDataProof {
  signed: SignedArbitraryData["signed"];
  signature: SignedArbitraryData["signature"];
}

interface AdenaAPI {
  AddEstablish(name: string, chainIds?: string | string[]): Promise<AdenaResponse<unknown>>;
  GetAccount(): Promise<AdenaResponse<AdenaAccount>>;
  DoContract(
    transaction: AdenaTransaction,
    options?: { withNotification?: boolean; isVisibleResult?: boolean },
  ): Promise<AdenaResponse<AdenaTransactionData>>;
  SignArbitrary(payload: {
    signer: string;
    data: string;
    purpose: string;
  }): Promise<AdenaResponse<AdenaSignDataProof>>;
}

// adena returns the injected wallet. The cast keeps our own minimal view of the
// extension API: the SDK's global declaration describes a newer payload shape
// than the one this app sends.
function adena(): AdenaAPI | undefined {
  return (window as unknown as { adena?: AdenaAPI }).adena;
}

export function hasAdena(): boolean {
  return typeof window !== "undefined" && Boolean(adena());
}

export async function getAdenaAccount(): Promise<AdenaAccount | null> {
  const wallet = adena();
  if (!wallet) {
    return null;
  }
  try {
    const response = await wallet.GetAccount();
    if (response.code === 0 && response.data) {
      return response.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function connectAdena(): Promise<AdenaAccount> {
  const wallet = adena();
  if (!wallet) {
    throw new Error(
      "Adena is not installed. Install the Adena wallet extension, then reload this page.",
    );
  }

  let establish: AdenaResponse<unknown>;
  try {
    establish = await wallet.AddEstablish("Bench");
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
  const wallet = adena();
  if (!wallet) {
    throw new Error("Adena is not installed");
  }
  const account = await getAdenaAccount();
  if (!account) {
    throw new Error("Connect an Adena account first");
  }

  const send = sendUgnot > 0 ? `${Math.floor(sendUgnot)}ugnot` : "";
  let response: AdenaResponse<AdenaTransactionData>;
  try {
    response = await wallet.DoContract(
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

// signArbitrary asks the connected wallet to sign a text message as an
// ADR-036 sign-data proof. Nothing is broadcast: the proof is stored off chain
// next to the message it covers.
export async function signArbitrary(
  data: string,
  purpose: string,
): Promise<AdenaSignDataProof> {
  const wallet = adena();
  if (!wallet) {
    throw new Error("Adena is not installed");
  }
  const account = await getAdenaAccount();
  if (!account) {
    throw new Error("Connect an Adena account first");
  }

  let response: AdenaResponse<AdenaSignDataProof>;
  try {
    response = await wallet.SignArbitrary({
      signer: account.address,
      data,
      purpose,
    });
  } catch (error) {
    throw new Error(
      error instanceof Error ? error.message : "The wallet could not sign the message",
    );
  }
  if (response.code !== 0 || response.status !== "success" || !response.data) {
    throw new Error(response.message || "Adena did not sign the message");
  }
  return response.data;
}
