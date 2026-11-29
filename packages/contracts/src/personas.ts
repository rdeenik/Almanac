import { z } from "zod";

export const PERSONAS = ["partner", "seller", "customer"] as const;
export const Persona = z.enum(PERSONAS);
export type Persona = z.infer<typeof Persona>;

export const SCOPES = ["quote:read", "quote:write", "agent:chat", "demo:reset", "tco:read", "proposal:read", "proposal:write"] as const;
export const Scope = z.enum(SCOPES);
export type Scope = z.infer<typeof Scope>;

/** Scopes a sandbox app may ever hold: read scopes only. */
export const isReadScope = (s: string) => s.endsWith(":read");
