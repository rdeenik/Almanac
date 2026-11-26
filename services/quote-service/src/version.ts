/** One version constant for the manifest and /health. Turning on FEATURE_POWER_SPACE is a minor bump (adds StatRow, needs sales/v1 1.1). */
export const BASE_VERSION = "1.0.0";
export const POWER_SPACE_VERSION = "1.1.0";
export const serviceVersion = (powerSpace: boolean) => (powerSpace ? POWER_SPACE_VERSION : BASE_VERSION);
export const salesCatalogMinVersion = (powerSpace: boolean) => (powerSpace ? "1.1" : "1.0");
