import { formatGnot, shortAddress } from "../lib/format";
import { useWallet } from "../WalletContext";

function coinAmount(coins: string | undefined): number {
  if (!coins) {
    return 0;
  }
  const match = coins.match(/(\d+)ugnot/);
  return match ? Number(match[1]) : 0;
}

export function WalletButton() {
  const { address, account, connecting, error, connect, disconnect, clearError } = useWallet();

  if (address) {
    return (
      <div className="wallet wallet-connected">
        <div className="wallet-balance">
          <span className="wallet-label">Balance</span>
          <strong>{formatGnot(coinAmount(account?.coins))}</strong>
        </div>
        <div className="wallet-address" title={address}>
          {shortAddress(address)}
        </div>
        <button className="button button-quiet" type="button" onClick={disconnect}>
          Disconnect
        </button>
      </div>
    );
  }

  return (
    <div className="wallet">
      {error ? (
        <button
          type="button"
          className="wallet-error"
          onClick={clearError}
          title="Dismiss"
        >
          {error}
        </button>
      ) : null}
      <button
        className="button button-primary"
        type="button"
        onClick={() => void connect()}
        disabled={connecting}
      >
        {connecting ? "Connecting..." : "Connect Adena"}
      </button>
    </div>
  );
}
