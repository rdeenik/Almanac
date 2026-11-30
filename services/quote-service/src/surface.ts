// Builds the A2UI v1.0 surface for one quote on catalog sales/v2 2.0: Catalog -> Configure -> Quote Builder.
// The service owns the layout tree; every value comes from views.ts (persona-filtered). Steps are 1-based everywhere.
// The data model is split: /form (client-owned inputs), /ui (catalog filters, never sent back), /view (service-owned
// display data). Components are replaced only on a step change; a field change gets a data-only update.
import { CATALOG_IDS, fieldAction, fieldByKey, fieldComponent, type A2uiComponent, type A2uiServerMessage } from "@purplestar/contracts";
import { formModel, lineColumns, uiModel, viewModel, type ViewCtx } from "./views.js";

export const STEPS = [{ id: "catalog", label: "Catalog" }, { id: "configure", label: "Configure" }, { id: "quote-builder", label: "Quote Builder" }];
export const surfaceId = (quoteId: string) => `quote-${quoteId}`;
export const clampStep = (n: number) => (Number.isFinite(n) ? Math.min(3, Math.max(1, Math.round(n))) : 1);

type C = A2uiComponent;
const path = (p: string) => ({ "@path": p });
const LOCK = path("/view/locked");
const text = (id: string, t: unknown, variant?: "caption" | "body"): C => ({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
const col = (id: string, children: string[]): C => ({ id, component: "Column", children });
const grid = (id: string, columns: string, children: string[], gap: "sm" | "md" | "lg" = "md"): C => ({ id, component: "Grid", columns, gap, children });
const panel = (id: string, title: string | undefined, children: string[], extra: Record<string, unknown> = {}): C => ({ id, component: "Panel", ...(title ? { title } : {}), children, ...extra });

/** An action carrying the quote id and the step the user is on (1-based, from /view/step). */
const ev = (c: ViewCtx, name: string, extra: Record<string, unknown> = {}) => ({ event: { name, context: { quoteId: c.q.id, step: path("/view/step"), ...extra } } });
/** Edit actions only for writers: readers get a locked surface without them. */
const edit = (c: ViewCtx, a: unknown) => (c.canWrite ? a : undefined);

/** A registry field bound to /form, locked by /view/locked, wired to its named action. */
function field(c: ViewCtx, key: string, id: string): C {
  const f = fieldByKey(key);
  const valuePath = `/form/${key}`;
  return fieldComponent(f, { id, valuePath, disabled: LOCK, action: edit(c, fieldAction(f, valuePath, { quoteId: c.q.id, step: path("/view/step") })), selectable: c.canWrite && c.q.status === "draft" }) as C;
}
/** A registry field used as a catalog filter, bound to /ui and never sent to the service. */
const filter = (key: string, id: string): C => fieldComponent(fieldByKey(key), { id, valuePath: `/ui/${key}` }) as C;

/** Breadcrumbs, tab stepper, notice, step body and the action bar. */
function frame(c: ViewCtx, body: string[], bar: unknown[]): C[] {
  return [
    { id: "root", component: "Column", children: ["crumbs", "stepper", "notice", ...body, "bar"] },
    {
      id: "crumbs", component: "Breadcrumbs",
      items: [
        { label: "Opportunities", action: { event: { name: "portal.openOpportunities", context: {} } } },
        { label: path("/view/oppLabel"), action: { event: { name: "portal.openOpportunity", context: { opportunityId: c.q.opportunityId } } } },
        { label: path("/view/title") },
      ],
    },
    // The catalog's Stepper index is zero-based; /view/stepIndex is /view/step - 1.
    { id: "stepper", component: "Stepper", steps: STEPS, current: path("/view/stepIndex") },
    text("notice", path("/view/notice"), "caption"),
    { id: "bar", component: "ActionBar", actions: bar },
  ];
}

const exit = (c: ViewCtx) => ({ id: "exit", label: "Exit", variant: "secondary", align: "start", action: { event: { name: "portal.openOpportunity", context: { opportunityId: c.q.opportunityId } } } });
const back = (c: ViewCtx) => ({ id: "back", label: "Back", variant: "secondary", align: "start", action: ev(c, "quote.prevStep") });
const next = (c: ViewCtx) => ({ id: "next", label: "Next", variant: "primary", align: "end", action: ev(c, "quote.nextStep") });

// ---- Step 1: Catalog ----
function catalogStep(c: ViewCtx): C[] {
  return [
    ...frame(c, ["tabs"], [exit(c), next(c)]),
    // Product Catalog comes first: the basic Tabs component has no initial-selection prop.
    { id: "tabs", component: "Tabs", tabs: [{ title: "Product Catalog", child: "catalogTab" }, { title: "Import from Sizer", child: "sizerTab" }] },
    text("sizerTab", "Import a sizing: ask the assistant in the chat, for example “Size 350 TB for VMware, 3 years”, then create the quote. It opens here with the capacity and term already set."),
    col("catalogTab", ["toolbar", "catalogGrid"]),
    grid("toolbar", "1fr auto auto", ["search", "cart", "layout"], "md"),
    { id: "search", component: "Field", label: "Search", value: path("/ui/query"), placeholder: "Search for products" },
    { id: "cart", component: "Badge", label: path("/view/cart"), tone: "neutral" },
    { id: "layout", component: "ChoicePicker", label: "View", display: "chips", options: [{ value: "grid", label: "Grid" }, { value: "list", label: "List" }], value: path("/ui/layout") },
    grid("catalogGrid", "280px 1fr", ["filters", "products"], "lg"),
    col("filters", ["fSku", "fFamily", "fCap", "fUnit", "fLine", "fGen"]),
    filter("skuType", "fSku"),
    filter("family", "fFamily"),
    filter("capacity", "fCap"),
    { id: "fUnit", component: "ChoicePicker", label: "Unit", display: "select", options: [{ value: "Usable TB", label: "Usable TB" }, { value: "Raw TB", label: "Raw TB" }], value: path("/ui/unit") },
    filter("line", "fLine"),
    filter("generation", "fGen"),
    {
      id: "products", component: "ProductGrid", items: path("/view/products"), query: path("/ui/query"), skuType: path("/ui/skuType"), family: path("/ui/family"),
      line: path("/ui/line"), generation: path("/ui/generation"), capacity: path("/ui/capacity"),
      // The View picker writes a one-element array; the grid takes "grid" or "list".
      layout: { "@call": "formatString", args: { value: "${/ui/layout/0}" } },
      selected: path("/form/product"),
      ...(c.canWrite ? { action: ev(c, "quote.setProduct", { productId: path("/form/product") }) } : {}),
    },
  ];
}

// ---- Step 2: Configure ----
function configureStep(c: ViewCtx): C[] {
  return [
    ...frame(c, ["cfgGrid", ...(c.powerSpace ? ["powerPanel"] : [])], [exit(c), back(c), next(c)]),
    grid("cfgGrid", "minmax(0, 1fr) 380px", ["cfgMain", "cfgSites"], "lg"),
    col("cfgMain", ["pProduct", "pSub", "pServices"]),
    col("cfgSites", ["sitesTitle", "siteCards"]),
    text("sitesTitle", "## Sites"),
    { id: "siteCards", component: "SummaryCardList", items: path("/view/siteCards"), selected: "a1" },
    // Product: header, capacity, connectivity, adapters
    panel("pProduct", undefined, ["prodHead", "capRow", "capSlider", "connRow", "adapterStatus", "adapterTable"]),
    { id: "prodHead", component: "ProductHeader", name: path("/view/productName"), tag: path("/view/productTag"), specs: path("/view/specs") },
    grid("capRow", "1fr 1fr", ["capUnit", "workload"], "md"),
    field(c, "unit", "capUnit"),
    field(c, "workload", "workload"),
    field(c, "capacity", "capSlider"),
    grid("connRow", "1fr 1fr", ["conn", "dcBox"], "lg"),
    field(c, "connectivity", "conn"),
    col("dcBox", ["dcLabel", "dcCheck"]),
    text("dcLabel", `**${fieldByKey("dcPower").label}**`),
    field(c, "dcPower", "dcCheck"),
    text("adapterStatus", path("/view/adapterStatus"), "caption"),
    {
      id: "adapterTable", component: "DataTable", dense: true, rows: path("/view/adapterRows"),
      columns: [{ key: "type", label: "Product Type" }, { key: "connectivity", label: "Connectivity" }, { key: "speed", label: "Speed" }, { key: "range", label: "Install / Range" }, { key: "qty", label: "Quantity", align: "end" }],
    },
    // Subscription
    panel("pSub", "Subscription", ["subLevels", "subRow1", "subRow2", "nrTitle", "nrTable"], { collapsible: true }),
    grid("subLevels", "1fr 1fr", ["level", "siteType"], "lg"),
    field(c, "subscriptionLevel", "level"),
    field(c, "siteType", "siteType"),
    grid("subRow1", "1fr 1fr 1fr", ["term", "tier", "provider"], "md"),
    field(c, "term", "term"),
    field(c, "supportTier", "tier"),
    field(c, "provider", "provider"),
    grid("subRow2", "1fr 1fr 1fr", ["supportMode"], "md"),
    field(c, "supportMode", "supportMode"),
    text("nrTitle", "**Non-Returnable Options**"),
    { id: "nrTable", component: "DataTable", dense: true, rows: path("/view/nrRows"), columns: [{ key: "type", label: "Product Type" }, { key: "level", label: "Non-Returnable Level" }, { key: "qty", label: "Quantity", align: "end" }] },
    // Professional services
    panel("pServices", "Professional Services", ["owner", "model", "instTitle", "instTable"], { collapsible: true }),
    field(c, "deliveryOwner", "owner"),
    field(c, "deliveryModel", "model"),
    text("instTitle", "**Installation Services**"),
    field(c, "installService", "instTable"),
    ...(c.powerSpace ? [panel("powerPanel", "Power and space", ["power"], { tone: "muted" }), { id: "power", component: "StatRow", stats: path("/view/power") } as C] : []),
  ];
}

// ---- Step 3: Quote Builder ----
function builderStep(c: ViewCtx): C[] {
  const q = c.q;
  const tone = q.status === "approved" ? "positive" : q.status === "pending" ? "info" : "warning";
  const writer = c.canWrite;
  const bar = [
    exit(c), back(c),
    { id: "export", label: "Export", variant: "secondary", align: "end", menu: [q.proposalUrl
      ? { label: "Open proposal ↗", action: { event: { name: "portal.openUrl", context: { url: q.proposalUrl } } } }
      : { label: "Create proposal", action: { event: { name: "proposal.create", context: { quoteId: q.id } } } }] },
    ...(writer ? [
      { id: "save", label: "Save", variant: "secondary", align: "end", action: ev(c, "quote.save") },
      { id: "submit", label: "Submit Quote for Approval", variant: "primary", align: "end", disabled: LOCK, action: ev(c, "quote.submit") },
    ] : []),
  ];
  const setConfig = (fieldName: string) => edit(c, ev(c, "quote.setConfig", { field: fieldName, value: path(`/form/${fieldName}`) }));
  return [
    ...frame(c, ["bHead", "bForm", "bStats", "bSchedule", "siteBadge", "applPanel", "disclaimer"], bar),
    grid("bHead", "auto 1fr", ["bLeft", "bRight"], "lg"),
    { id: "bLeft", component: "Row", align: "center", children: ["bId", "bStatus", "bApproval", "bPrimary"] },
    text("bId", `**${q.id}**`),
    { id: "bStatus", component: "Badge", label: path("/view/statusLabel"), tone },
    { id: "bApproval", component: "Badge", label: path("/view/approvalLabel"), tone: "warning" },
    { id: "bPrimary", component: "Badge", label: "Primary", tone: "info" },
    { id: "bRight", component: "Row", justify: "end", align: "center", children: ["tcoDlg", "docsDlg"] },
    // The TCO parts are built by sales.tco; which parts a persona gets is decided in app.ts (tcoPartsFor).
    { id: "tcoDlg", component: "Dialog", label: "TCO", title: "5-year TCO (illustrative)", children: tcoChildren(c) },
    ...(c.tcoEl ? c.tcoEl.components : [text("tcoMissing", "TCO estimate unavailable right now.")]),
    { id: "docsDlg", component: "Dialog", label: "Documents", title: "Documents", count: path("/view/documentsCount"), children: ["proposalBox"] },
    // The proposal box: Create proposal, or once it exists, Open proposal (portal.openUrl). sales.proposal may also
    // extend it in place after proposal.create (shared-surface contract: ids proposalBox, proposalText, proposalBtn).
    ...proposalBox(c),
    grid("bForm", "2fr 1.2fr 1.2fr 1.4fr 1.4fr", ["fName", "fExpires", "fBilling", "fOpp", "fAccount"], "md"),
    { id: "fName", component: "Field", label: "Quote Name", value: path("/form/name"), disabled: LOCK, ...(writer ? { action: setConfig("name") } : {}) },
    { id: "fExpires", component: "Field", label: "Expires On", type: "date", value: path("/form/expiresOn"), disabled: LOCK, ...(writer ? { action: setConfig("expiresOn") } : {}) },
    field(c, "billingFrequency", "fBilling"),
    col("fOpp", ["fOppL", "fOppV"]), text("fOppL", "**Opportunity**"), text("fOppV", path("/view/oppLabel")),
    col("fAccount", ["fAccL", "fAccV"]), text("fAccL", "**Account**"), text("fAccV", path("/view/account")),
    { id: "bStats", component: "StatGrid", items: path("/view/stats") },
    col("bSchedule", writer ? ["schedL", "schedV", "schedBtn"] : ["schedL", "schedV"]), text("schedL", "**Payment Schedule**"), text("schedV", path("/view/scheduleText")),
    ...(writer ? [{ id: "schedBtn", component: "Button", child: "schedBtnText", action: ev(c, "quote.generateSchedule") } as C, text("schedBtnText", "Generate")] : []),
    { id: "siteBadge", component: "Badge", label: "Site 1", tone: "warning" },
    panel("applPanel", undefined, ["applHead", "lineTable"]),
    { id: "applHead", component: "ProductHeader", name: path("/view/productName"), tag: path("/view/productTag"), meta: path("/view/applianceMeta") },
    { id: "lineTable", component: "DataTable", rows: path("/view/lineRows"), columns: lineColumns(c.persona) },
    text("disclaimer", path("/view/disclaimer"), "caption"),
  ];
}

function proposalBox(c: ViewCtx): C[] {
  const q = c.q;
  if (q.proposalUrl)
    return [
      col("proposalBox", ["proposalText", "proposalBtn"]),
      text("proposalText", "The customer proposal is ready: a standalone page with the customer's prices and the TCO comparison. Anyone with the link can open it for 30 days."),
      { id: "proposalBtn", component: "Button", child: "proposalBtnText", variant: "primary", action: { event: { name: "portal.openUrl", context: { url: q.proposalUrl } } } },
      text("proposalBtnText", "Open proposal ↗"),
    ];
  return [
    col("proposalBox", c.canWrite ? ["proposalText", "proposalBtn"] : ["proposalText"]),
    text("proposalText", c.canWrite ? "Create a customer-facing proposal with the customer's prices and the TCO comparison." : "No proposal yet."),
    ...(c.canWrite ? [{ id: "proposalBtn", component: "Button", child: "proposalBtnText", variant: "primary", action: { event: { name: "proposal.create", context: { quoteId: q.id } } } } as C, text("proposalBtnText", "Create proposal")] : []),
  ];
}

const tcoChildren = (c: ViewCtx) => {
  const r = c.tcoEl?.roots;
  return r ? [r.picker, r.chart, r.view, r.note].filter((x): x is string => !!x) : ["tcoMissing"];
};

export function stepComponents(c: ViewCtx): C[] {
  return c.step === 1 ? catalogStep(c) : c.step === 2 ? configureStep(c) : builderStep(c);
}

/** Open: the whole surface and the whole data model. */
export function openMessages(c: ViewCtx): A2uiServerMessage[] {
  const sid = surfaceId(c.q.id);
  return [
    { version: "1.0", createSurface: { surfaceId: sid, catalogId: CATALOG_IDS.salesV2 } },
    { version: "1.0", updateComponents: { surfaceId: sid, components: stepComponents(c) } },
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/", value: { form: formModel(c.q), ui: uiModel(c.q), view: viewModel(c), ...(c.tcoEl?.dataModel ?? {}) } } },
  ];
}

/** Step change: replace the components, reseed the form (values may have changed elsewhere), refresh /view. /ui is kept. */
export function stepMessages(c: ViewCtx): A2uiServerMessage[] {
  const sid = surfaceId(c.q.id);
  return [
    { version: "1.0", updateComponents: { surfaceId: sid, components: stepComponents(c) } },
    ...tcoData(c),
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/form", value: formModel(c.q) } },
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/view", value: viewModel(c) } },
  ];
}

const tcoData = (c: ViewCtx): A2uiServerMessage[] =>
  Object.entries(c.tcoEl?.dataModel ?? {}).map(([k, value]) => ({ version: "1.0", updateDataModel: { surfaceId: surfaceId(c.q.id), path: `/${k}`, value } }));

/** A new competitor: the TCO parts again (the model list changes with the vendor) and their data. */
export function tcoMessages(c: ViewCtx): A2uiServerMessage[] {
  const sid = surfaceId(c.q.id);
  return [
    { version: "1.0", updateComponents: { surfaceId: sid, components: c.tcoEl ? c.tcoEl.components : [text("tcoMissing", "TCO estimate unavailable right now.")] } },
    ...tcoData(c),
  ];
}

/** Field change: data only, so the page doesn't jump. /form is resent only when the service normalised a value. */
export function dataMessages(c: ViewCtx, opts: { resetForm?: boolean } = {}): A2uiServerMessage[] {
  const sid = surfaceId(c.q.id);
  return [
    ...(opts.resetForm ? [{ version: "1.0", updateDataModel: { surfaceId: sid, path: "/form", value: formModel(c.q) } } as A2uiServerMessage] : []),
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/view", value: viewModel(c) } },
  ];
}
