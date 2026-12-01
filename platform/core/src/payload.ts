// Validates A2UI v1.0 server-to-client messages against the frozen catalogs a payload declares.
// The catalog JSON is the contract: components are checked against it, not against any renderer's code.
import { Validator, type OutputUnit } from "@cfworker/json-schema";
import { parseCatalogId, PLATFORM_URL } from "@purplestar/contracts";
import type { CatalogDoc } from "@purplestar/catalogs";
import commonTypes from "@purplestar/catalogs/schemas/a2ui-v1_0-common_types.json" with { type: "json" };
import type { Frozen } from "./files.js";

const COMMON_ID = "https://a2ui.org/specification/v1_0/common_types.json";
const OPS = ["createSurface", "updateComponents", "updateDataModel", "deleteSurface", "callRendererFunction", "agentFunctionResponse"] as const;
const UAX31 = /^[\p{ID_Start}_][\p{ID_Continue}]*$/u;

export interface PayloadIssue { message: number; path: string; error: string }
export interface PayloadReport { ok: boolean; errors: PayloadIssue[]; warnings: PayloadIssue[]; catalogs: { id: string; version: string }[] }

export interface CatalogRef { id: string; version: string }

/** "id@1.1" -> { id, version } */
export function parseCatalogRef(ref: string): CatalogRef | null {
  const at = ref.lastIndexOf("@");
  if (at < 0) return null;
  const id = ref.slice(0, at), version = ref.slice(at + 1);
  return parseCatalogId(id) && /^\d+\.\d+$/.test(version) ? { id, version } : null;
}

export async function loadDeclaredCatalogs(frozen: Frozen, refs: CatalogRef[], aliases: Record<string, string> = {}) {
  const docs = new Map<string, CatalogDoc>();
  const errors: string[] = [];
  for (const ref of refs) {
    const canonical = aliases[ref.id] ?? ref.id;
    const p = parseCatalogId(canonical);
    if (!p) { errors.push(`${ref.id} is not a catalog ID`); continue; }
    if (p.base !== PLATFORM_URL) { errors.push(`${ref.id} is not an Almanac catalog (catalog IDs start with ${PLATFORM_URL})`); continue; }
    const doc = await frozen.catalog(p.name, p.major, ref.version);
    if (!doc) {
      const latest = await frozen.latestMinor(p.name, p.major);
      errors.push(latest ? `${p.name}/v${p.major} has no version ${ref.version} (latest is ${latest.version})` : `${p.name}/v${p.major} does not exist`);
      continue;
    }
    docs.set(canonical, doc);
  }
  return { docs, errors };
}

export function validatePayload(messages: unknown, docs: Map<string, CatalogDoc>, aliases: Record<string, string> = {}): Omit<PayloadReport, "catalogs"> {
  const errors: PayloadIssue[] = [];
  const warnings: PayloadIssue[] = [];
  if (!Array.isArray(messages)) return { ok: false, errors: [{ message: -1, path: "", error: "messages must be an array" }], warnings };

  // One validator per (catalog, component type), each knowing the common types and every declared catalog.
  const validators = new Map<string, Validator>();
  const validatorFor = (doc: CatalogDoc, type: string) => {
    const key = `${doc.$id}#${type}`;
    let v = validators.get(key);
    if (!v) {
      v = new Validator({ allOf: [{ $ref: `${COMMON_ID}#/$defs/ComponentCommon` }, { $ref: `${String(doc.$id)}#/components/${type}` }], unevaluatedProperties: false } as never, "2020-12", false);
      v.addSchema(commonTypes as never, COMMON_ID);
      // common_types refers to catalog.json#/$defs/anyFunction for function calls. Point it at this catalog's
      // functions (sales/v2 defines formatString, formatCurrency, ...); catalogs without functions accept none.
      // The function schemas are inlined: the validator only resolves pointers into the keywords it knows.
      const fns = doc.functions && !Array.isArray(doc.functions) ? Object.values(doc.functions) : [];
      const anyFunction = fns.length ? { oneOf: fns } : { not: {} };
      v.addSchema({ $id: "https://a2ui.org/specification/v1_0/catalog.json", $defs: { anyFunction, anyComponent: {} } } as never);
      for (const d of docs.values()) v.addSchema(d as never, String(d.$id));
      validators.set(key, v);
    }
    return v;
  };

  const surfaces = new Map<string, { catalogId?: string; ids: Set<string>; refs: { from: string; to: string; message: number }[] }>();
  const declared = [...docs.keys()];

  messages.forEach((msg: any, i) => {
    const err = (path: string, error: string) => errors.push({ message: i, path, error });
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return err("", "Each message must be an object");
    if (msg.version !== "1.0") err("/version", `version must be "1.0" (got ${JSON.stringify(msg.version)})`);
    const ops = OPS.filter((k) => k in msg);
    const extra = Object.keys(msg).filter((k) => k !== "version" && !OPS.includes(k as never));
    if (extra.length) err("", `Unknown message keys: ${extra.join(", ")}`);
    if (ops.length !== 1) return err("", `A message has exactly one of ${OPS.slice(0, 4).join(", ")} (found ${ops.length ? ops.join(", ") : "none"})`);
    const op = ops[0];
    const body = msg[op];
    if (!body || typeof body !== "object") return err(`/${op}`, `${op} must be an object`);
    if (typeof body.surfaceId !== "string" || !body.surfaceId) return err(`/${op}/surfaceId`, "surfaceId is required");

    if (op === "createSurface") {
      if (surfaces.has(body.surfaceId)) err(`/${op}/surfaceId`, `Surface ${body.surfaceId} is created twice without deleteSurface`);
      const catalogId = typeof body.catalogId === "string" ? aliases[body.catalogId] ?? body.catalogId : undefined;
      if (!catalogId) err(`/${op}/catalogId`, "createSurface needs a catalogId (the surface's default catalog)");
      else if (!docs.has(catalogId)) err(`/${op}/catalogId`, `Default catalog ${body.catalogId} is not one of the declared catalogs (${declared.join(", ") || "none"})`);
      const allowed = ["surfaceId", "catalogId", "sendDataModel", "components", "dataModel", "metadata"];
      const bad = Object.keys(body).filter((k) => !allowed.includes(k));
      if (bad.length) err(`/${op}`, `Unknown createSurface keys: ${bad.join(", ")}`);
      if (body.theme !== undefined) err(`/${op}/theme`, "No styling in payloads: themes come from the app's tokens");
      surfaces.set(body.surfaceId, { catalogId, ids: new Set(), refs: [] });
      if (body.components) checkComponents(i, `/${op}/components`, body.surfaceId, body.components);
      if (body.dataModel !== undefined && (typeof body.dataModel !== "object" || Array.isArray(body.dataModel))) err(`/${op}/dataModel`, "dataModel must be an object");
    } else if (op === "updateComponents") {
      if (!Array.isArray(body.components) || !body.components.length) return err(`/${op}/components`, "components must be a non-empty array");
      if (!surfaces.has(body.surfaceId)) warnings.push({ message: i, path: `/${op}/surfaceId`, error: `No createSurface for ${body.surfaceId} earlier in this payload; assuming the renderer already has it` });
      checkComponents(i, `/${op}/components`, body.surfaceId, body.components);
    } else if (op === "updateDataModel") {
      if (body.path !== undefined && (typeof body.path !== "string" || !body.path.startsWith("/"))) err(`/${op}/path`, "path must be a JSON Pointer starting with /");
    }
  });

  function checkComponents(message: number, base: string, surfaceId: string, comps: unknown) {
    if (!Array.isArray(comps)) { errors.push({ message, path: base, error: "components must be an array" }); return; }
    const surface = surfaces.get(surfaceId) ?? { catalogId: undefined, ids: new Set<string>(), refs: [] };
    surfaces.set(surfaceId, surface);
    comps.forEach((c: any, j) => {
      const path = `${base}/${j}`;
      const err = (p: string, e: string) => errors.push({ message, path: path + p, error: e });
      if (!c || typeof c !== "object") return err("", "component must be an object");
      if (typeof c.id !== "string" || !UAX31.test(c.id)) return err("/id", `Component id ${JSON.stringify(c.id)} must be a UAX #31 identifier (letters, digits, underscore; no hyphens or dots)`);
      if (surface.ids.has(c.id)) warnings.push({ message, path: path + "/id", error: `Component id ${c.id} appears twice; the later one replaces the earlier` });
      surface.ids.add(c.id);
      const type = c.component;
      if (typeof type !== "string") return err("/component", "component (the type name) is required");
      const raw = typeof c["@catalogId"] === "string" ? c["@catalogId"] : surface.catalogId;
      const catalogId = raw ? aliases[raw] ?? raw : undefined;
      if (!catalogId) return err("/@catalogId", `${c.id}: no catalog (set @catalogId or the surface's catalogId)`);
      const doc = docs.get(catalogId);
      if (!doc) return err("/@catalogId", `${c.id} (${type}) uses catalog ${raw}, which is not declared`);
      if (!(type in doc.components)) {
        const elsewhere = [...docs.entries()].find(([, d]) => type in d.components)?.[0];
        return err("/component", `${type} is not in ${shortName(catalogId)}@${version(doc)}` + (elsewhere ? ` (it is in ${shortName(elsewhere)}: set "@catalogId")` : ". It is not in any declared catalog version."));
      }
      const res = validatorFor(doc, type).validate(c);
      if (!res.valid) for (const e of leafErrors(res.errors)) err(e.instanceLocation.replace(/^#/, ""), `${c.id} (${type}): ${friendly(e)}`);
      for (const ref of childRefs(c)) surface.refs.push({ from: c.id, to: ref, message });
    });
  }

  for (const [surfaceId, s] of surfaces) {
    for (const r of s.refs) if (!s.ids.has(r.to)) warnings.push({ message: r.message, path: "", error: `${r.from} refers to child ${r.to}, which is not in this payload (surface ${surfaceId})` });
    if (s.ids.size && !s.ids.has("root")) warnings.push({ message: -1, path: "", error: `Surface ${surfaceId} has no component with id "root"` });
  }
  return { ok: errors.length === 0, errors, warnings };
}

const shortName = (id: string) => { const p = parseCatalogId(id); return p ? `${p.name}/v${p.major}` : id; };
const version = (d: CatalogDoc) => d.metadata?.extensions?.purplestar?.version ?? "?";

function childRefs(c: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (typeof c.child === "string") out.push(c.child);
  if (Array.isArray(c.children)) for (const x of c.children) if (typeof x === "string") out.push(x);
  return out;
}

function leafErrors(errs: OutputUnit[]): OutputUnit[] {
  const structural = new Set(["allOf", "$ref", "anyOf", "oneOf", "properties", "items", "if", "then", "else"]);
  const leaves = errs.filter((e) => !structural.has(e.keyword));
  const seen = new Set<string>();
  return (leaves.length ? leaves : errs).filter((e) => { const k = e.instanceLocation + e.error; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
}

function friendly(e: OutputUnit) {
  if (e.keyword === "unevaluatedProperties" || e.keyword === "false") {
    const prop = e.instanceLocation.split("/").pop();
    return `unknown property "${prop}"${/style|color|class|font|theme/i.test(prop ?? "") ? " (no styling in payloads: the app themes with tokens)" : ""}`;
  }
  return e.error;
}
