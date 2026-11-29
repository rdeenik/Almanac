/**
 * One version constant for the manifest and /health.
 * 2.0.0: the quote flow moves to catalog sales/v2 (Catalog -> Configure -> Quote Builder). A new major, because
 *        apps need a renderer that implements sales/v2.
 * Turning on FEATURE_POWER_SPACE is a further minor bump (adds the Power and space panel).
 */
export const BASE_VERSION = "2.0.0";
export const POWER_SPACE_VERSION = "2.1.0";
export const serviceVersion = (powerSpace: boolean) => (powerSpace ? POWER_SPACE_VERSION : BASE_VERSION);
/** Everything the flow uses, StatRow included, is in sales/v2 2.0. */
export const salesCatalogMinVersion = (_powerSpace: boolean) => "2.0";
