/**
 * One version constant for the manifest and /health.
 * 1.1.0: quote header with a status Badge, live price on step 1, option table wired to the quote (sales/v1 1.2).
 * Turning on FEATURE_POWER_SPACE is a further minor bump (adds the Power and space StatRow).
 */
export const BASE_VERSION = "1.1.0";
export const POWER_SPACE_VERSION = "1.2.0";
export const serviceVersion = (powerSpace: boolean) => (powerSpace ? POWER_SPACE_VERSION : BASE_VERSION);
/** Badge and OptionTable currentLabel need sales/v1 1.2, which also contains StatRow. */
export const salesCatalogMinVersion = (_powerSpace: boolean) => "1.2";
