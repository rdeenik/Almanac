import { z } from "zod";

/** A2UI v1.0 renderer -> agent `action` message (verified against @a2ui/web_core v1_0 schemas). */
export const A2uiActionMessage = z.object({
  version: z.literal("1.0"),
  action: z.object({
    name: z.string().min(1).max(100),
    surfaceId: z.string().max(200),
    sourceComponentId: z.string().max(200),
    timestamp: z.string(),
    context: z.record(z.unknown()).default({}),
    userMessage: z.string().optional(),
  }),
});
export type A2uiActionMessage = z.infer<typeof A2uiActionMessage>;

/** Request body for POST /a2ui on any PurpleStar service: one A2UI action, or chat text (agent only). */
export const A2uiRequest = z.union([
  A2uiActionMessage,
  z.object({ text: z.string().min(1).max(2000), surfaceId: z.string().max(200).optional() }),
]);
export type A2uiRequest = z.infer<typeof A2uiRequest>;

/** A2UI v1.0 agent -> renderer messages. Loose here; full validation is Almanac's validate_payload. */
export type A2uiServerMessage =
  | { version: "1.0"; createSurface: { surfaceId: string; catalogId?: string; sendDataModel?: boolean; components?: A2uiComponent[]; dataModel?: Record<string, unknown>; metadata?: { extensions?: Record<string, unknown> } } }
  | { version: "1.0"; updateComponents: { surfaceId: string; components: A2uiComponent[] } }
  | { version: "1.0"; updateDataModel: { surfaceId: string; path?: string; value?: unknown } }
  | { version: "1.0"; deleteSurface: { surfaceId: string } };

export type A2uiComponent = { id: string; component: string; "@catalogId"?: string; [prop: string]: unknown };

/**
 * Response envelope for POST /a2ui. `messages` is the A2UI message array.
 * `outcomes` reports results (for example `quote.created`). Services never navigate.
 */
export interface A2uiResponse {
  messages: A2uiServerMessage[];
  outcomes?: { type: string; [k: string]: unknown }[];
}
