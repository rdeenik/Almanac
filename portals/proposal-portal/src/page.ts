// The customer-facing proposal: a standalone, print-friendly page in the proposal theme. Self-contained (the theme's
// variables are inlined, the TCO chart is an SVG data URI, the theme's fonts are system fonts). It shows customer
// prices only: the data comes from sales.proposal, which read the quote with customer-persona credentials.
import type { ProposalData } from "./client.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const usd2 = (n: number | undefined) => (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

const WORKLOAD_COPY: Record<string, { headline: string; body: string }> = {
  vmware: { headline: "Virtualization that stays out of the way", body: "Consolidate your VMware estate on one shared, always-fast platform. Datastores grow without re-architecture, and upgrades never interrupt a running virtual machine." },
  databases: { headline: "Predictable latency for the databases that matter", body: "Give transactional and analytical databases consistent response times, instant snapshots and clones, and recovery measured in minutes rather than hours." },
  "file-object": { headline: "One platform for unstructured data at scale", body: "Serve file and object workloads from a single pool. Capacity expands on demand, with the same simple operating model from the first terabyte to the last." },
  ai: { headline: "Data infrastructure that keeps accelerators busy", body: "Feed training and inference pipelines at the throughput they need, and scale capacity and performance together as models and datasets grow." },
};


/** `css` is the proposal theme's variables plus page.css (both imported as text by the Worker). */
export function renderProposal(d: ProposalData, css: string, issued: Date): string {
  const q = d.quote;
  const account = q.account ?? "your organization";
  const copy = WORKLOAD_COPY[q.workload] ?? WORKLOAD_COPY.vmware;
  const date = issued.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const years = q.termMonths / 12;
  const t = d.tco;
  const saving = t?.figures.find((f) => /saving/i.test(f.label))?.value;
  const totalRow = t?.rows.find((r) => r.id === "total");

  const tcoSection = t
    ? `<section class="sec" id="tco"><div class="num">03</div><div>
      <h2>What it costs to own, over 5 years</h2>
      <p class="lede">Acquisition is only part of the story. Power, space, support and refreshes add up, and they are where a modern platform pays for itself.</p>
      ${t.chart ? `<figure class="chart"><img src="${esc(t.chart)}" alt="Five-year cost of ownership: PurpleStar compared with ${esc(t.competitor)}." width="880" height="250"></figure>` : ""}
      ${saving ? `<div class="saving"><span class="saving-n">${esc(saving)}</span><span class="saving-t">estimated saving over five years, compared with ${esc(t.competitor)}</span></div>` : ""}
      <div class="scroll"><table class="tbl"><thead><tr><th>Cost</th><th class="r">PurpleStar</th><th class="r">${esc(t.competitor)}</th></tr></thead>
      <tbody>${t.rows.filter((r) => r.id !== "total").map((r) => `<tr><td>${esc(r.cells.item)}</td><td class="r">${esc(r.cells.ours)}</td><td class="r">${esc(r.cells.theirs)}</td></tr>`).join("")}</tbody>
      ${totalRow ? `<tfoot><tr><td>${esc(totalRow.cells.item)}</td><td class="r">${esc(totalRow.cells.ours)}</td><td class="r">${esc(totalRow.cells.theirs)}</td></tr></tfoot>` : ""}</table></div>
      <p class="note">What-if comparison with illustrative assumptions. Not a commitment.</p>
      <ul class="assump"><li>PurpleStar is costed at the subscription price in this proposal, over five years.</li><li>The comparison system is costed at its typical acquisition price, yearly support and a refresh within five years.</li><li>Power at an illustrative $0.18 per kWh, rack space at an illustrative yearly cost per rack unit.</li></ul>
    </div></section>`
    : `<section class="sec" id="tco"><div class="num">03</div><div><h2>Total cost of ownership</h2><p class="lede">The cost comparison isn't available right now. Please ask your contact for an updated copy.</p></div></section>`;

  const c = d.customer;
  const pricing = c
    ? `<section class="sec" id="pricing"><div class="num">04</div><div>
      <h2>Your investment</h2>
      <p class="lede">What you pay for this ${esc(q.capacityTb.toLocaleString("en-US"))} TB platform, line by line and in total.</p>
      <div class="invest"><div><div class="big">${esc(usd2(c.total))}</div><div class="l">Total for the ${esc(q.termMonths)}-month term</div></div>
        <div>${c.facts.map((f) => `<div class="row"><span>${esc(f.label)}</span><b>${esc(f.value)}</b></div>`).join("")}</div></div>
      <div class="scroll"><table class="tbl price"><thead><tr><th>Product</th><th class="r">Qty</th><th class="r">Term (mo)</th><th class="r">Unit price</th><th class="r">Line total</th></tr></thead>
      <tbody>${c.lines.map((l) => l.kind === "group"
        ? `<tr class="grp"><td colspan="5">${esc(l.sku)}</td></tr>`
        : `<tr class="${l.kind === "sub" ? "subrow" : "item"}"><td>${esc(l.sku)}</td><td class="r">${esc((l.qty ?? 0).toLocaleString("en-US"))}</td><td class="r">${esc(l.termMonths ?? "")}</td><td class="r">${esc(usd2(l.unitPrice))}</td><td class="r">${esc(usd2(l.lineTotal))}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td colspan="4">Total</td><td class="r">${esc(usd2(c.total))}</td></tr></tfoot></table></div>
    </div></section>`
    : `<section class="sec" id="pricing"><div class="num">04</div><div><h2>Your investment</h2><p class="lede">The pricing isn't available right now. Please ask your contact for an updated copy.</p></div></section>`;

  return `<!doctype html>
<html lang="en" data-ps-theme="proposal"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Proposal for ${esc(account)} · ${esc(q.id)}</title>
<style>${css}</style></head>
<body>
<header class="cover">
  <svg class="arcs" viewBox="0 0 600 600" aria-hidden="true">${[290, 240, 190, 140, 90].map((r, i) => `<circle cx="600" cy="300" r="${r}" ${i === 3 ? 'class="hot"' : `opacity="${(0.16 + i * 0.04).toFixed(2)}"`}/>`).join("")}<circle class="dot" cx="600" cy="300" r="14"/></svg>
  <div class="wrap mark"><b><svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.6l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.7l-6.4 3.5L7 14.1l-5.3-5 7.2-.9z"/></svg>PurpleStar</b><span>Proposal ${esc(q.id)}</span></div>
  <div class="wrap cover-main">
    <div class="kicker">Prepared for ${esc(account)}</div>
    <h1>Data infrastructure, <em>simplified.</em></h1>
    <p class="sub">${esc(copy.headline)}. A ${esc(q.capacityTb.toLocaleString("en-US"))} TB ${esc(q.product.title)} platform on a ${esc(years)}-year term, with the numbers to back it up.</p>
  </div>
  <div class="wrap cover-meta">
    <div><strong>${esc(date)}</strong>Issued</div>
    <div><strong>${esc(q.id)}</strong>Quote</div>
    <div><strong>${esc(q.opportunityId)}</strong>Opportunity</div>
  </div>
</header>
<main class="wrap">
  <section class="sec"><div class="num">01</div><div>
    <h2>${esc(copy.headline)}</h2>
    <p class="lede">${esc(copy.body)}</p>
    <div class="pillars">
      <div class="pillar"><h3>Always fast</h3><p>Consistent performance for ${esc(q.workloadLabel)}, from the first day to the last.</p></div>
      <div class="pillar"><h3>Upgrades in place</h3><p>Controllers and capacity are upgraded without downtime. No forklift migrations, no buying the same thing twice.</p></div>
      <div class="pillar"><h3>Small footprint</h3><p>${esc(q.product.rackUnits)} rack units for the base system, a fraction of the power and space of a legacy array.</p></div>
    </div>
  </div></section>
  <section class="sec"><div class="num">02</div><div>
    <h2>Sized for your workload</h2>
    <p class="lede">Capacity and term, as configured with your account team: ${esc(q.product.title)} ${esc(q.product.tag)}.</p>
    <div class="stats">
      <div class="stat"><div class="n">${esc(q.capacityTb.toLocaleString("en-US"))}<span class="u">TB</span></div><div class="l">Capacity</div></div>
      <div class="stat"><div class="n">${esc(q.termMonths)}<span class="u">months</span></div><div class="l">Term</div></div>
      <div class="stat"><div class="n word">${esc(q.workloadLabel)}</div><div class="l">Workload</div></div>
    </div>
  </div></section>
  ${tcoSection}
  ${pricing}
</main>
<footer><div class="wrap">
  <p><strong>Illustrative pricing and estimates.</strong> PurpleStar is a fictitious vendor. Figures in this document are for demonstration only and are not an offer. Taxes, shipping and local terms are not included.</p>
  <p>Proposal for ${esc(account)} · ${esc(q.id)} · ${esc(date)}</p>
</div></footer>
</body></html>`;
}

/** The page for a missing, expired or tampered link. Says nothing about whether the quote exists. */
export function notFoundPage(css: string): string {
  return `<!doctype html><html lang="en" data-ps-theme="proposal"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Proposal not found</title><style>${css}</style></head>
<body><main class="wrap" style="padding-top:18vh"><div class="kicker">PurpleStar proposal</div><h2>This link isn't valid.</h2><p class="lede">It may have expired. Please ask your account team for a new link.</p></main></body></html>`;
}
