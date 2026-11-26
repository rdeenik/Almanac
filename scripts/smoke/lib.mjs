// Helpers for smoke checks against running Workers. Secrets are read from .local or env and never printed.
import { localSecrets } from "../local-bootstrap.mjs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const URLS = {
  almanac: process.env.ALMANAC_URL ?? "http://localhost:8787",
  admin: process.env.ADMIN_URL ?? "http://localhost:8788",
  quote: process.env.QUOTE_URL ?? "http://localhost:8791",
  agent: process.env.AGENT_URL ?? "http://localhost:8792",
  partner: process.env.PARTNER_URL ?? "http://localhost:8801",
  seller: process.env.SELLER_URL ?? "http://localhost:8802",
};
export const secrets = () => localSecrets(root);
export const decode = (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());

export async function token(id, secret, extra = {}) {
  const res = await fetch(`${URLS.almanac}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64") },
    body: new URLSearchParams({ grant_type: "client_credentials", ...extra }),
  });
  return { status: res.status, body: await res.json() };
}

let failures = 0;
export function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
}
export function done() {
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
  process.exit(failures ? 1 : 0);
}
