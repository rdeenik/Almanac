import type { Persona } from "./personas.js";

/** Claims in an Almanac access token (ES256 JWT). `kid` is in the header. */
export interface AccessTokenClaims {
  iss: string;
  /** `app:<id>` or `svc:<id>` */
  sub: string;
  /** Service IDs this client may call. */
  aud: string[];
  /** Space-separated scopes. */
  scope: string;
  persona: Persona;
  iat: number;
  exp: number;
  jti: string;
}

export const TOKEN_TTL_SECONDS = 15 * 60;
/** Portals refresh this long before expiry. */
export const TOKEN_REFRESH_MARGIN_SECONDS = 60;

export const SECRET_PREFIXES = { builder: "bld", app: "app", service: "svc" } as const;

/**
 * Almanac reads a service's discovery files (manifest, OpenAPI, examples) with a 60-second token that carries only
 * this scope, its own subject and the service's ID as audience. Services serve those files to this scope only, and
 * refuse a token with this scope everywhere else.
 */
export const DESCRIBE_SCOPE = "service:describe";
export const ALMANAC_SUBJECT = "almanac:registry";
export const DESCRIBE_TOKEN_TTL_SECONDS = 60;
