const env = import.meta.env;

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export const config = {
  rpcUrl: trimSlash(env.VITE_RPC_URL || "https://rpc.onyx.testnets.gno.land:443"),
  chainId: env.VITE_CHAIN_ID || "onyx-1",
  realmPath: env.VITE_REALM_PATH || "gno.land/r/benchowner/bench",
  gnowebUrl: trimSlash(env.VITE_GNOWEB_URL || "https://onyx.testnets.gno.land"),
  gnoscanUrl: trimSlash(env.VITE_GNOSCAN_URL || "https://gnoscan.io"),
  briefStoreUrl: trimSlash(env.VITE_BRIEF_STORE_URL || ""),
};

export const gnowebRealmUrl =
  config.gnowebUrl + "/" + config.realmPath.replace(/^gno\.land\//, "");

export function gnowebRenderUrl(path: string): string {
  return gnowebRealmUrl + ":" + path;
}

export function txExplorerUrl(hash: string): string {
  return config.gnoscanUrl + "/transactions/details?hash=" + encodeURIComponent(hash);
}
