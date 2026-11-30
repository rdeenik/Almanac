// Builds @purplestar/a2ui-react: ESM bundle (catalog data inlined, peers external), type declarations, CSS,
// and writes the catalog coverage this version implements into package.json `a2ui.catalogs`.
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkgPath = resolve(here, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
rmSync(resolve(here, "dist"), { recursive: true, force: true });
mkdirSync(resolve(here, "dist"), { recursive: true });

await build({
  entryPoints: [resolve(here, "src/index.ts")],
  outfile: resolve(here, "dist/index.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime", "@a2ui/react", "@a2ui/web_core", "@a2ui/web_core/*", "@a2ui/markdown-it", "zod", "@purplestar/tokens"],
  define: { __RENDERER_VERSION__: JSON.stringify(pkg.version) },
  logLevel: "warning",
});
copyFileSync(resolve(here, "src/styles.css"), resolve(here, "dist/styles.css"));
execSync("npx tsc -p tsconfig.build.json", { cwd: here, stdio: "inherit" });

const { COVERAGE } = await import("./src/coverage.js");
pkg.a2ui = { catalogs: COVERAGE, protocolVersion: "1.0" };
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
console.log(`[a2ui-react] built ${pkg.version}; coverage`, COVERAGE);
