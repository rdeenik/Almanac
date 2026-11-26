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
