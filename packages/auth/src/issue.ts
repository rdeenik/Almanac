import { SignJWT, importJWK, exportJWK, generateKeyPair, calculateJwkThumbprint, type JWK } from "jose";
import type { AccessTokenClaims, Persona } from "@purplestar/contracts";
import { TOKEN_TTL_SECONDS } from "@purplestar/contracts";

export interface SigningKey {
  kid: string;
  privateKey: CryptoKey;
  publicJwk: JWK;
}

/** Load the ES256 private JWK from the `ALMANAC_SIGNING_KEY` secret. The `kid` is the key's thumbprint unless set. */
export async function loadSigningKey(secretJson: string): Promise<SigningKey> {
  const jwk = JSON.parse(secretJson) as JWK;
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.d) throw new Error("ALMANAC_SIGNING_KEY must be a private EC P-256 JWK");
  const kid = jwk.kid ?? (await calculateJwkThumbprint({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }));
  const privateKey = (await importJWK({ ...jwk, alg: "ES256" }, "ES256")) as CryptoKey;
  const { d: _d, ...pub } = jwk;
  return { kid, privateKey, publicJwk: { ...pub, kid, alg: "ES256", use: "sig" } };
}

/** Generate a new ES256 key pair, returned as a private JWK (with kid). Used by scripts/generate-signing-key.ts and local dev. */
export async function generateSigningJwk(): Promise<JWK> {
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  const jwk = await exportJWK(privateKey);
  const kid = await calculateJwkThumbprint({ kty: jwk.kty!, crv: jwk.crv, x: jwk.x, y: jwk.y });
  return { ...jwk, kid, alg: "ES256" };
}

export interface TokenClient {
  /** `app:<id>` or `svc:<id>` */
  sub: string;
  persona: Persona;
  audiences: string[];
}

export async function issueToken(
  key: SigningKey,
  issuer: string,
  client: TokenClient,
  scopes: string[],
  opts: { ttlSeconds?: number; now?: number } = {},
): Promise<{ token: string; claims: AccessTokenClaims }> {
  const iat = Math.floor((opts.now ?? Date.now()) / 1000);
  const claims: AccessTokenClaims = {
    iss: issuer,
    sub: client.sub,
    aud: client.audiences,
    scope: scopes.join(" "),
    persona: client.persona,
    iat,
    exp: iat + (opts.ttlSeconds ?? TOKEN_TTL_SECONDS),
    jti: crypto.randomUUID(),
  };
  const token = await new SignJWT({ scope: claims.scope, persona: claims.persona })
    .setProtectedHeader({ alg: "ES256", kid: key.kid, typ: "at+jwt" })
    .setIssuer(claims.iss)
    .setSubject(claims.sub)
    .setAudience(claims.aud)
    .setIssuedAt(claims.iat)
    .setExpirationTime(claims.exp)
    .setJti(claims.jti)
    .sign(key.privateKey);
  return { token, claims };
}
