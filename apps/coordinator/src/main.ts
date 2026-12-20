import { Keypair } from "@stellar/stellar-sdk";
import { createServer } from "./server.ts";
const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("Invalid PORT.");
let key: Keypair | undefined;
try {
  if (process.env.RELAYER_SECRET)
    key = Keypair.fromSecret(process.env.RELAYER_SECRET);
} catch {
  throw Error("Invalid relayer configuration.");
}
const url = await createServer(key).listen({ port, host: "127.0.0.1" });
console.log("CrossFlow Testnet", url, key ? "relayer enabled" : "read-only");
