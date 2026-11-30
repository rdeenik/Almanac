// Capability links for customer-facing pages (the proposal portal). A link carries `t=<exp>.<sig>`, where sig is
// HMAC-SHA256 over "<purpose>:<subject>:<exp>" with a secret held only by the signer (sales.proposal) and the verifier
// (proposal-portal). Anyone with the link can open the page until it expires; nothing else is granted.
const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 30 days. */
export const SHARE_TOKEN_TTL_SECONDS = 30 * 86400;

async function sign(secret: string, message: string) {
  if (secret.length < 32) throw new Error("share secret too short");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

/** A share token for one subject (e.g. a quote id), valid until now + ttl. */
export async function signShareToken(secret: string, purpose: string, subject: string, nowSeconds = Math.floor(Date.now() / 1000), ttlSeconds = SHARE_TOKEN_TTL_SECONDS) {
  const exp = nowSeconds + ttlSeconds;
  return `${exp}.${await sign(secret, `${purpose}:${subject}:${exp}`)}`;
}

/** True only for an unexpired token signed for exactly this purpose and subject. Constant-time comparison. */
export async function verifyShareToken(secret: string, purpose: string, subject: string, token: string | null | undefined, nowSeconds = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!secret || !token || token.length > 200) return false;
  const m = /^(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (exp <= nowSeconds || exp > nowSeconds + SHARE_TOKEN_TTL_SECONDS + 300) return false;
  const expected = await sign(secret, `${purpose}:${subject}:${exp}`);
  let diff = expected.length ^ m[2].length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (m[2].charCodeAt(i) | 0);
  return diff === 0;
}
