/**
 * One version constant for the manifest and /health.
 * 2.0.0: the quote flow moves to catalog sales/v2 (Catalog -> Configure -> Quote Builder). A new major, because
 *        apps need a renderer that implements sales/v2.
 * 2.1.0: 2.0.0 with FEATURE_POWER_SPACE (adds the Power and space panel).
 * 2.2.0: the reference layout: catalog filters and list view, Configure with product, subscription and services
 *        panels and a Sites column, Quote Builder with header badges, Documents dialog, form row, persona stats,
 *        payment schedule and the full line table. Steps are 1-based; the data model is split into /form, /ui, /view
 *        and field edits get data-only updates. Adds quote.save and quote.generateSchedule.
 * 2.3.0: 2.2.0 with FEATURE_POWER_SPACE.
 * 2.2.1 / 2.3.1: subscription levels are Platinum and Bronze (SKU suffix PLT / BRZ); stored quotes map the old names.
 */
export const BASE_VERSION = "2.2.1";
export const POWER_SPACE_VERSION = "2.3.1";
export const serviceVersion = (powerSpace: boolean) => (powerSpace ? POWER_SPACE_VERSION : BASE_VERSION);
/** Everything the flow uses, StatRow included, is in sales/v2 2.0. */
export const salesCatalogMinVersion = (_powerSpace: boolean) => "2.0";
