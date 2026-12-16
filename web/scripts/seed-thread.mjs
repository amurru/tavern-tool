// Signs one Bench thread message with a local key and prints the ADR-036
// sign-data proof as JSON on stdout. This mirrors what Adena's
// SignArbitrary does in the browser, so a demo thread can be seeded without a
// wallet.
//
// Usage:
//   node scripts/seed-thread.mjs <mnemonic-file> <signer-address> <data> \
//     [origin] [purpose] [chain-id]
//
// The mnemonic file is read only; the mnemonic is never printed. The address
// must be the one derived from that mnemonic (the script refuses otherwise).
import fs from "node:fs";
import * as bip39 from "bip39";
import * as bip32 from "bip32";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { bech32 } from "@scure/base";
import { makeArbitrarySignDoc, getArbitrarySignBytes } from "@adena-wallet/sdk";

const [
  ,
  ,
  mnemonicPath,
  signer,
  data,
  origin = "https://bench-web.amurru.workers.dev",
  purpose = "bench/thread",
  chainId = "onyx-1",
] = process.argv;

if (!mnemonicPath || !signer || !data) {
  console.error("usage: seed-thread.mjs <mnemonic-file> <signer> <data> [origin] [purpose] [chain-id]");
  process.exit(2);
}

// gnokey writes the mnemonic as the last line of its `add` output.
const lines = fs
  .readFileSync(mnemonicPath, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);
const mnemonic = lines[lines.length - 1];
if (mnemonic.split(/\s+/).length !== 24) {
  throw new Error("expected a 24-word mnemonic on the last line of the file");
}

const seed = bip39.mnemonicToSeedSync(mnemonic);
const hd = bip32.fromSeed(seed).derivePath("m/44'/118'/0'/0/0");
const privateKey = hd.privateKey;
const publicKey = secp256k1.getPublicKey(privateKey, true);

// The proof is only meaningful if the key really controls the named address.
const words = bech32.decode(signer).words;
const signerBytes = bech32.fromWords(words);
const addressBytes = ripemd160(sha256(publicKey));
if (Buffer.from(signerBytes).compare(Buffer.from(addressBytes)) !== 0) {
  throw new Error(`the mnemonic does not derive ${signer}`);
}

const doc = makeArbitrarySignDoc({ chainId, signer, data, origin, purpose });
const digest = sha256(getArbitrarySignBytes(doc));
const signature = secp256k1.sign(digest, privateKey, { prehash: false }); // compact r||s, low-S

const proof = {
  signed: doc,
  signature: {
    pubKey: {
      typeUrl: "/tm.PubKeySecp256k1",
      value: Buffer.from(publicKey).toString("base64"),
    },
    signature: Buffer.from(signature).toString("base64"),
  },
};
process.stdout.write(JSON.stringify(proof));
