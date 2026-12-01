import { useEffect, useState, type FC } from "react";
import { MessageProcessor, Catalog, type SurfaceModel, type ActionPayload } from "@a2ui/web_core";
import { A2uiSurface, MarkdownContext, type ReactCatalogComponent } from "@a2ui/react";
import { renderMarkdown } from "@a2ui/markdown-it";
import type { A2uiServerMessage, A2uiComponent, A2uiResponse } from "@purplestar/contracts";
import { catalogFor, COVERAGE, IMPLEMENTED } from "./coverage.js";
import { injectPurpleStarStyles } from "./v2/styles.js";
import { UnknownComponent, INTERNAL_CATALOG_ID } from "./components/unknown.js";

export type Theme = "helix" | "command-center" | "classic" | "proposal" | (string & {});
export const THEMES = ["helix", "command-center", "classic", "proposal"] as const;
export type ActionEvent = Pick<ActionPayload, "name" | "surfaceId" | "sourceComponentId" | "timestamp" | "context">;
export type ActionResult = A2uiResponse | A2uiServerMessage[] | void;

export interface RendererOptions {
  /** Catalogs this app was resolved against, as `{ id, version }` (from Almanac `resolve`). Defaults to everything implemented. */
  catalogs?: { id: string; version?: string }[];
  /** Alias catalog ID -> canonical catalog ID (for example a company-domain ID). */
  catalogAliases?: Record<string, string>;
  theme: Theme;
  /** Every user action. Return the service's response (or messages) and the renderer applies it. */
  onAction?: (action: ActionEvent) => Promise<ActionResult> | ActionResult;
  /** Outcomes the service reported, such as `quote.created`. */
  onOutcome?: (outcome: { type: string; [k: string]: unknown }) => void;
  onError?: (error: unknown) => void;
}

export interface PurpleStarRenderer {
  readonly theme: Theme;
  readonly processor: MessageProcessor<ReactCatalogComponent>;
  readonly coverage: Record<string, string>;
  /** Apply A2UI messages (or a full service response). */
  process(input: A2uiServerMessage[] | A2uiResponse): void;
  Surface: FC<{ surfaceId: string; className?: string }>;
}

/** Rewrite messages so every component is one this renderer can draw. Unknown types become UnknownComponent. */
export function adaptMessages(
  messages: A2uiServerMessage[],
  known: Map<string, Set<string>>,
  aliases: Record<string, string>,
  surfaceDefaults: Map<string, string | undefined>,
): A2uiServerMessage[] {
  const canon = (id?: string) => (id ? aliases[id] ?? id : id);
  const fix = (surfaceId: string, list: A2uiComponent[] | undefined) =>
    list?.map((c) => {
      const catalog = canon(c["@catalogId"]) ?? surfaceDefaults.get(surfaceId);
      const ok = catalog && known.get(catalog)?.has(c.component);
      if (ok) return c["@catalogId"] ? { ...c, "@catalogId": catalog } : c;
      return { id: c.id, component: "UnknownComponent", "@catalogId": INTERNAL_CATALOG_ID, originalType: c.component, originalCatalog: catalog };
    });
  return messages.map((m) => {
    if ("createSurface" in m) {
      const requested = canon(m.createSurface.catalogId);
      surfaceDefaults.set(m.createSurface.surfaceId, requested);
      // A default catalog we don't know would make the processor reject the surface. Keep the surface; components fall back.
      const catalogId = requested && known.has(requested) ? requested : undefined;
      return { version: "1.0", createSurface: { ...m.createSurface, catalogId, components: fix(m.createSurface.surfaceId, m.createSurface.components) } };
    }
    if ("updateComponents" in m) return { version: "1.0", updateComponents: { ...m.updateComponents, components: fix(m.updateComponents.surfaceId, m.updateComponents.components)! } };
    if ("deleteSurface" in m) surfaceDefaults.delete(m.deleteSurface.surfaceId);
    return m;
  });
}

export function createRenderer(opts: RendererOptions): PurpleStarRenderer {
  const aliases = opts.catalogAliases ?? {};
  const wanted = opts.catalogs?.map((c) => ({ id: aliases[c.id] ?? c.id, version: c.version })) ?? Object.keys(IMPLEMENTED).map((id) => ({ id, version: undefined }));
  const catalogs: Catalog<ReactCatalogComponent>[] = [];
  const known = new Map<string, Set<string>>();
  injectPurpleStarStyles();
  for (const w of wanted) {
    const catalog = catalogFor(w.id, w.version);
    if (!catalog) continue;
    catalogs.push(catalog);
    known.set(w.id, new Set(catalog.components.keys()));
  }
  catalogs.push(new Catalog(INTERNAL_CATALOG_ID, "1.0", [UnknownComponent]));
  known.set(INTERNAL_CATALOG_ID, new Set(["UnknownComponent"]));

  const surfaceDefaults = new Map<string, string | undefined>();
  let renderer: PurpleStarRenderer;

  const process = (input: A2uiServerMessage[] | A2uiResponse) => {
    const messages = Array.isArray(input) ? input : input.messages ?? [];
    const outcomes = Array.isArray(input) ? [] : input.outcomes ?? [];
    if (messages.length) {
      const adapted = adaptMessages(messages, known, aliases, surfaceDefaults);
      const errors = processor.processMessagesWithErrors(adapted);
      if (errors.length) opts.onError?.(errors);
    }
    for (const o of outcomes) opts.onOutcome?.(o);
  };

  const processor = new MessageProcessor<ReactCatalogComponent>(catalogs, async (action: ActionPayload) => {
    try {
      const result = await opts.onAction?.({ name: action.name, surfaceId: action.surfaceId, sourceComponentId: action.sourceComponentId, timestamp: action.timestamp, context: action.context });
      if (result) process(result);
    } catch (e) {
      opts.onError?.(e);
    }
  }, { version: "1.0", reportErrorsOnly: true, errorHandler: (e) => opts.onError?.(e) });

  const Surface: FC<{ surfaceId: string; className?: string }> = ({ surfaceId, className }) => {
    const surface = useSurface(processor, surfaceId);
    return (
      <div className={["ps-surface", "ps-a2ui", `ps-theme-${opts.theme}`, className].filter(Boolean).join(" ")} data-ps-theme={opts.theme} data-surface-id={surfaceId}>
        <MarkdownContext.Provider value={renderMarkdown}>{surface ? <A2uiSurface surface={surface} /> : null}</MarkdownContext.Provider>
      </div>
    );
  };

  renderer = { theme: opts.theme, processor, coverage: COVERAGE, process, Surface };
  return renderer;
}

function useSurface(processor: MessageProcessor<ReactCatalogComponent>, id: string) {
  const [surface, setSurface] = useState<SurfaceModel<ReactCatalogComponent> | undefined>(() => processor.model.surfacesMap.get(id));
  useEffect(() => {
    const sync = () => setSurface(processor.model.surfacesMap.get(id));
    sync();
    const a = processor.onSurfaceCreated(sync);
    const b = processor.onSurfaceDeleted(sync);
    return () => { a.unsubscribe(); b.unsubscribe(); };
  }, [processor, id]);
  return surface;
}
