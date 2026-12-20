import {
  StellarWalletsKit as Kit,
  Networks,
} from "@creit.tech/stellar-wallets-kit";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { KleverModule } from "@creit.tech/stellar-wallets-kit/modules/klever";
import { ScopulyModule } from "@creit.tech/stellar-wallets-kit/modules/scopuly";
import { authorizeEntry, xdr, StrKey } from "@stellar/stellar-sdk/base";
import { checkEntry } from "@crossflow/protocol/auth";
import { config, type Proposal } from "@crossflow/protocol";
Kit.init({
  modules: [new VarialModule(), new KleverModule(), new ScopulyModule()],
  network: Networks.TESTNET,
});
async function check() {
  const injected = window as Window & {
    kleverWallet?: { stellar?: { signAuthEntry?: unknown } };
    scopuly?: { signAuthEntry?: unknown };
  };
  const provider =
    Kit.selectedModule.productId === "klever"
      ? injected.kleverWallet?.stellar
      : Kit.selectedModule.productId === "scopuly"
        ? injected.scopuly
        : undefined;
  if (
    (provider && typeof provider.signAuthEntry !== "function") ||
    typeof Kit.selectedModule.signAuthEntry !== "function" ||
    typeof Kit.signAuthEntry !== "function"
  )
    throw Error("SEP-43 signAuthEntry unavailable. Try another wallet.");
  if ((await Kit.getNetwork()).networkPassphrase !== config.passphrase)
    throw Error("Switch your wallet to Stellar Testnet and retry.");
}
export async function connect(id: string) {
  Kit.setWallet(id);
  if (!(await Kit.selectedModule.isAvailable()))
    throw Error("Wallet unavailable. Enable the extension and retry.");
  const { address } = await Kit.fetchAddress();
  await check();
  if (!StrKey.isValidEd25519PublicKey(address))
    throw Error("A Stellar G-account is required.");
  return address;
}
export const disconnect = () => Kit.disconnect();
export async function sign(p: Proposal) {
  const { terms: t, side, entry } = p;
  if (!side || !entry || p.expiresAt <= Date.now())
    throw Error("Open a valid side link.");
  const owner = t[side];
  await check();
  if ((await Kit.fetchAddress()).address !== owner)
    throw Error("Connect the wallet that owns this side.");
  const e = xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64");
  checkEntry(t, side, e);
  const signed = await authorizeEntry(
    e,
    async (preimage) => {
      const result = await Kit.signAuthEntry(preimage.toXdr("base64"), {
        address: owner,
        networkPassphrase: config.passphrase,
      });
      if (result.signerAddress && result.signerAddress !== owner)
        throw Error("Unexpected signer.");
      return Uint8Array.from(atob(result.signedAuthEntry), (c) =>
        c.charCodeAt(0),
      );
    },
    t.deadline,
    config.passphrase,
    owner,
  );
  return signed.toXdr("base64");
}
