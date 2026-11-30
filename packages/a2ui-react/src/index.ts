export { createRenderer, adaptMessages, THEMES, type RendererOptions, type PurpleStarRenderer, type ActionEvent, type ActionResult, type Theme } from "./renderer.js";
export { COVERAGE, IMPLEMENTED, componentsFor, catalogFor, CORE_1_1_ADDED } from "./coverage.js";
export * as v2 from "./v2/index.js";
export { UnknownComponent, INTERNAL_CATALOG_ID } from "./components/unknown.js";
export * as core from "./components/core.js";
export * as sales from "./components/sales.js";
export { formatValue } from "./format.js";
export const RENDERER_VERSION: string = __RENDERER_VERSION__;
declare const __RENDERER_VERSION__: string;
