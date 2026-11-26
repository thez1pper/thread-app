// Bundles the API together with the workspace packages (@thread/core, @thread/db – shipped as TypeScript
// sources) while keeping third-party dependencies external, so the container only needs `npm ci --omit=dev`.
import { build } from "esbuild";
import { readFileSync } from "node:fs";

const deps = (p) => Object.keys(JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8")).dependencies ?? {});
const external = [...new Set([...deps("./package.json"), ...deps("../../packages/db/package.json"), ...deps("../../packages/core/package.json")])].filter(
  (d) => !d.startsWith("@thread/"),
);

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: "dist/index.mjs",
  external,
  sourcemap: false,
  logLevel: "info",
});
