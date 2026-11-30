// THE quote configuration fields: keys, labels, allowed values, defaults and step grouping, in one place.
// The quote service's flow and the chat agent both build their inputs from this list with `fieldComponent`, so they
// offer the same fields and values and cannot drift apart. No prices here: pricing lives only in the quote service.
// ILLUSTRATIVE and fictitious (vendor "PurpleStar").
import { WORKLOADS } from "./actions.js";

export type FieldKind = "chips" | "select" | "multi" | "slider" | "checkbox" | "rows";
export type Scalar = string | number | boolean;
export interface FieldOption { value: string; label: string }

export interface FieldDef {
  /** Key in the data model: `/form/<key>` in the quote flow, `/cfg/<key>` in chat. */
  key: string;
  label: string;
  kind: FieldKind;
  /** Quote field it saves to. Absent for catalog filters, which never reach the service. */
  quoteKey?: string;
  options?: readonly FieldOption[];
  slider?: { min: number; max: number; step: number; unit: string };
  checkboxLabel?: string;
  default: Scalar | string[];
  /** The named quote action this field sends when it changes, and the context key holding the value. */
  action?: { name: string; valueKey: string; field?: string };
}

const opts = (xs: readonly (string | number)[], prefix = "", suffix = ""): FieldOption[] => xs.map((v) => ({ value: String(v), label: `${prefix}${v}${suffix}` }));

export const SKU_TYPES = ["Products", "Accessories", "Services"] as const;
export const PRODUCT_FAMILIES = ["PurpleBlock", "PurpleFile"] as const;
export const PRODUCT_LINES = ["Xtreme", "Perf", "Stor", "Blade"] as const;
export const PRODUCT_GENERATIONS = ["R5", "R4"] as const;
export const CAPACITY_UNITS = ["Usable TB", "Raw TB"] as const;
export const CONNECTIVITY = ["ETH", "FC"] as const;
export const SUBSCRIPTION_LEVELS = ["PurpleStar//Forever", "PurpleStar//Foundation"] as const;
export const SITE_TYPES = ["Standard", "Dark Site", "Secure Site"] as const;
export const SUPPORT_TIERS = ["Standard", "Premium", "Premium Plus"] as const;
export const PROVIDERS = ["PSP - PurpleStar Service Provider", "Direct"] as const;
export const SUPPORT_MODES = ["Partner-led", "PurpleStar-led"] as const;
export const DELIVERY_OWNERS = ["PurpleStar", "Partner", "Customer"] as const;
export const DELIVERY_MODELS = ["On Site", "Remote"] as const;
export const INSTALL_SERVICES = [
  { id: "install-onsite", description: "PurpleBlock install, on site", qty: 1 },
  { id: "install-remote", description: "PurpleBlock remote install", qty: 1 },
] as const;
export const BILLING_FREQUENCIES = ["Monthly", "Quarterly", "Annual", "One-time"] as const;
export const CAPACITY_MIN_TB = 100;
export const CAPACITY_MAX_TB = 4200;
export const CAPACITY_STEP_TB = 25;

const setConfig = (field: string) => ({ name: "quote.setConfig", valueKey: "value", field });

export const FIELDS: FieldDef[] = [
  // Catalog filters (client-side only)
  { key: "skuType", label: "SKU Type", kind: "multi", options: opts(SKU_TYPES), default: [] },
  { key: "family", label: "Product Family", kind: "multi", options: opts(PRODUCT_FAMILIES), default: [] },
  { key: "line", label: "Product Line", kind: "multi", options: opts(PRODUCT_LINES, "//"), default: [] },
  { key: "generation", label: "Product Generation", kind: "multi", options: opts(PRODUCT_GENERATIONS), default: [] },
  // Product
  { key: "capacity", label: "Capacity", kind: "slider", quoteKey: "capacityTb", slider: { min: CAPACITY_MIN_TB, max: CAPACITY_MAX_TB, step: CAPACITY_STEP_TB, unit: "TB" }, default: 350, action: { name: "quote.setCapacity", valueKey: "capacityTb" } },
  { key: "unit", label: "Capacity unit", kind: "select", quoteKey: "capacityUnit", options: opts(CAPACITY_UNITS), default: "Usable TB", action: setConfig("capacityUnit") },
  { key: "workload", label: "Workload", kind: "select", quoteKey: "workload", options: WORKLOADS.map((w) => ({ value: w.value, label: w.label })), default: "vmware", action: { name: "quote.setWorkload", valueKey: "workload" } },
  { key: "connectivity", label: "Default Connectivity", kind: "chips", quoteKey: "connectivity", options: opts(CONNECTIVITY), default: "ETH", action: setConfig("connectivity") },
  { key: "dcPower", label: "Optional Power Supply", kind: "checkbox", checkboxLabel: "DC", quoteKey: "dcPower", default: false, action: setConfig("dcPower") },
  // Subscription
  { key: "subscriptionLevel", label: "Subscription Level", kind: "chips", quoteKey: "subscriptionLevel", options: opts(SUBSCRIPTION_LEVELS), default: "PurpleStar//Forever", action: setConfig("subscriptionLevel") },
  { key: "siteType", label: "Site Type", kind: "chips", quoteKey: "siteType", options: opts(SITE_TYPES), default: "Standard", action: setConfig("siteType") },
  { key: "term", label: "Term (months)", kind: "select", quoteKey: "termMonths", options: opts([12, 36, 60], "", " months"), default: 36, action: { name: "quote.setTerm", valueKey: "termMonths" } },
  { key: "supportTier", label: "Support Tier", kind: "select", quoteKey: "supportTier", options: opts(SUPPORT_TIERS), default: "Premium", action: setConfig("supportTier") },
  { key: "provider", label: "Provider", kind: "select", quoteKey: "provider", options: opts(PROVIDERS), default: "PSP - PurpleStar Service Provider", action: setConfig("provider") },
  { key: "supportMode", label: "Partner Support Mode", kind: "select", quoteKey: "supportMode", options: opts(SUPPORT_MODES), default: "Partner-led", action: setConfig("supportMode") },
  // Professional services
  { key: "deliveryOwner", label: "Delivery Owner", kind: "chips", quoteKey: "deliveryOwner", options: opts(DELIVERY_OWNERS), default: "Partner", action: setConfig("deliveryOwner") },
  { key: "deliveryModel", label: "Delivery Model", kind: "chips", quoteKey: "deliveryModel", options: opts(DELIVERY_MODELS), default: "On Site", action: setConfig("deliveryModel") },
  { key: "installService", label: "Installation Services", kind: "rows", quoteKey: "installService", options: INSTALL_SERVICES.map((s) => ({ value: s.id, label: s.description })), default: "install-onsite", action: setConfig("installService") },
  // Quote Builder
  { key: "billingFrequency", label: "Billing Frequency", kind: "select", quoteKey: "billingFrequency", options: opts(BILLING_FREQUENCIES), default: "Monthly", action: setConfig("billingFrequency") },
];

export function fieldByKey(key: string): FieldDef {
  const f = FIELDS.find((x) => x.key === key);
  if (!f) throw new Error(`Unknown field ${key}`);
  return f;
}
export const fieldByQuoteKey = (quoteKey: string) => FIELDS.find((x) => x.quoteKey === quoteKey);

/** Step grouping. `flowStep` is the quote flow step that shows it (1 Catalog, 2 Configure). Chat walks these in order. */
export const QUOTE_STEPS = [
  { id: "catalog", title: "Catalog", flowStep: 1, fields: ["skuType", "family", "line", "generation", "capacity"] },
  { id: "product", title: "Configure: product", flowStep: 2, fields: ["unit", "workload", "capacity", "connectivity", "dcPower"] },
  { id: "subscription", title: "Configure: subscription", flowStep: 2, fields: ["subscriptionLevel", "siteType", "term", "supportTier", "provider", "supportMode"] },
  { id: "services", title: "Configure: professional services", flowStep: 2, fields: ["deliveryOwner", "deliveryModel", "installService"] },
] as const;

/** Defaults of the saved fields, keyed by quote field. */
export const FIELD_DEFAULTS: Record<string, Scalar> = Object.fromEntries(FIELDS.filter((f) => f.quoteKey).map((f) => [f.quoteKey!, f.default as Scalar]));

// ---- values: the data model holds what the components bind to (string arrays for pickers) ----

/** A stored quote value as the component binds it. */
export function toFormValue(f: FieldDef, v: unknown): unknown {
  if (f.kind === "slider") return Number(v);
  if (f.kind === "checkbox") return v === true;
  if (f.kind === "rows") return String(v ?? "");
  if (f.kind === "multi") return Array.isArray(v) ? v.map(String) : [];
  return v === undefined || v === null || v === "" ? [] : [String(v)];
}

/**
 * Parse what a component sent back (a string array from a picker, a number from a slider, ...) into the stored value.
 * Returns undefined when it isn't allowed. Sliders are range-checked here; product-specific ranges are the service's job.
 */
export function parseFieldValue(f: FieldDef, raw: unknown): Scalar | undefined {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (f.kind === "checkbox") return typeof v === "boolean" ? v : undefined;
  if (f.kind === "slider") {
    const n = Number(v);
    const s = f.slider!;
    return Number.isInteger(n) && n >= s.min && n <= s.max && n % s.step === 0 ? n : undefined;
  }
  if (f.kind === "multi") return undefined;
  if (v === undefined || v === null) return undefined;
  if (!f.options!.some((o) => o.value === String(v))) return undefined;
  return typeof f.default === "number" ? Number(v) : String(v);
}

/** Display label of a stored value ("vmware" -> "VMware", 36 -> "36 months"). */
export const fieldLabel = (key: string, v: unknown) => fieldByKey(key).options?.find((o) => o.value === String(v))?.label ?? String(v);

// ---- the one place a field becomes an A2UI component (sales/v2 2.0) ----
const path = (p: string) => ({ "@path": p });

export interface BuildOpts {
  id: string;
  /** Data-model path holding the value, e.g. "/form/term" or "/cfg/term". */
  valuePath: string;
  /** A DynamicBoolean, e.g. { "@path": "/view/locked" }, or true. */
  disabled?: unknown;
  /** An A2UI action. The quote flow supplies one; chat leaves it off. */
  action?: unknown;
  /** Data-model path of the installation rows (kind "rows"). */
  rowsPath?: string;
  selectable?: boolean;
}

/** The field's action, carrying its value from the data model. `extra` adds context such as the quote id. */
export function fieldAction(f: FieldDef, valuePath: string, extra: Record<string, unknown> = {}) {
  if (!f.action) return undefined;
  return { event: { name: f.action.name, context: { ...extra, ...(f.action.field ? { field: f.action.field } : {}), [f.action.valueKey]: path(valuePath) } } };
}

export function fieldComponent(f: FieldDef, o: BuildOpts): Record<string, unknown> & { id: string; component: string } {
  const common = { id: o.id, ...(o.disabled !== undefined ? { disabled: o.disabled } : {}), ...(o.action ? { action: o.action } : {}) };
  switch (f.kind) {
    case "slider":
      return { ...common, component: "Slider", label: f.label, min: f.slider!.min, max: f.slider!.max, step: f.slider!.step, unit: f.slider!.unit, showInput: true, value: path(o.valuePath) };
    case "checkbox":
      return { ...common, component: "CheckBox", label: f.checkboxLabel ?? f.label, value: path(o.valuePath) };
    case "rows":
      return {
        id: o.id, component: "OptionTable", rows: path(o.rowsPath ?? "/view/installRows"), rowKey: "id",
        columns: [{ key: "description", label: "Description" }, { key: "qty", label: "Quantity", align: "end" }],
        selected: path(o.valuePath), selectable: o.selectable !== false, ...(o.selectable !== false && o.action ? { action: o.action } : {}),
      };
    default:
      return {
        ...common, component: "ChoicePicker", label: f.label, options: f.options!.map((x) => ({ value: x.value, label: x.label })), value: path(o.valuePath),
        display: f.kind === "select" ? "select" : "chips", ...(f.kind === "multi" ? { mode: "multiple" } : {}),
      };
  }
}

/** Rows for the installation-services table. */
export const installRows = () => INSTALL_SERVICES.map((s) => ({ id: s.id, cells: { description: s.description, qty: s.qty } }));

export const PRICING_DISCLAIMER = "Illustrative pricing for a fictitious vendor (PurpleStar). Not an offer. Taxes, shipping and local terms are not included.";

// ---- the chat wizard's configuration (/cfg): the same shape as the quote flow's /form ----

/** Defaults by form key, as the components bind them (pickers hold string arrays). */
export const CFG_DEFAULTS: Record<string, unknown> = Object.fromEntries(FIELDS.map((f) => [f.key, toFormValue(f, f.default)]));

/**
 * Validate a configuration draft and fill every missing field from the defaults. Unknown keys are dropped; a value
 * that is present must be allowed. Returns the form-shaped cfg, or the first problems found.
 */
export function completeCfg(input: unknown): { ok: true; cfg: Record<string, unknown> } | { ok: false; errors: string[] } {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const cfg: Record<string, unknown> = { ...CFG_DEFAULTS };
  const errors: string[] = [];
  for (const f of FIELDS) {
    const v = raw[f.key];
    if (v === undefined || v === null || (Array.isArray(v) && v.length === 0 && f.kind !== "multi")) continue;
    if (f.kind === "multi") {
      const xs = Array.isArray(v) ? v.map(String) : [];
      if (!xs.every((x) => f.options!.some((o) => o.value === x))) errors.push(`${f.label}: not an allowed value`);
      else cfg[f.key] = xs;
      continue;
    }
    const parsed = parseFieldValue(f, v);
    if (parsed === undefined) errors.push(`${f.label}: not an allowed value`);
    else cfg[f.key] = toFormValue(f, parsed);
  }
  for (const k of ["opportunityId", "productId"] as const) {
    const v = Array.isArray(raw[k]) ? (raw[k] as unknown[])[0] : raw[k];
    if (typeof v === "string" && v !== "") {
      if (!/^[a-z0-9-]{3,40}$/i.test(v)) errors.push(`${k}: not a valid id`);
      else cfg[k] = v;
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, cfg };
}

/** A completed cfg as quote fields (the shape POST /quotes takes). Filters are dropped. */
export function cfgToQuoteFields(cfg: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const f of FIELDS) {
    if (!f.quoteKey) continue;
    const v = parseFieldValue(f, cfg[f.key]);
    if (v !== undefined) out[f.quoteKey] = v;
  }
  if (typeof cfg.productId === "string" && cfg.productId) out.productId = cfg.productId;
  return out;
}

/** A short "Label: value" recap of a cfg, for chat messages and the summary. */
export function cfgRecap(cfg: Record<string, unknown>, keys: readonly string[]): { label: string; value: string }[] {
  return keys.map((k) => {
    const f = fieldByKey(k);
    const v = parseFieldValue(f, cfg[k]);
    const value = f.kind === "slider" ? `${Number(v ?? cfg[k]).toLocaleString("en-US")} ${f.slider!.unit}` : f.kind === "checkbox" ? (v ? f.checkboxLabel ?? "Yes" : "No") : fieldLabel(k, v);
    return { label: f.label.replace(" (months)", ""), value };
  });
}
