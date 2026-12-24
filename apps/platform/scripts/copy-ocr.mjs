/**
 * Copies the text recognition (DV-75) from node_modules to `public/ocr`, so that it comes from our own
 * origin. The folder is not in git. Runs before `dev` and `build`, and before the E2E tests.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const folderOf = (name) => dirname(require.resolve(`${name}/package.json`));
const target = resolve(dirname(fileURLToPath(import.meta.url)), "../public/ocr");
const core = folderOf("tesseract.js-core");
const files = [
  [join(folderOf("tesseract.js"), "dist/worker.min.js"), "worker.min.js"],
  // The browser gets one of these three: with relaxed SIMD, with SIMD or without.
  ...readdirSync(core)
    .filter((name) => name.endsWith("lstm.wasm.js"))
    .map((name) => [join(core, name), `core/${name}`]),
  [
    join(folderOf("@tesseract.js-data/eng"), "4.0.0_best_int/eng.traineddata.gz"),
    "lang/eng.traineddata.gz",
  ],
];
if (files.length !== 5) throw new Error("tesseract.js-core does not have the three expected files");
for (const [from, to] of files) {
  const file = join(target, to);
  const data = readFileSync(from);
  // Written only when it changed: a running dev server reads and watches this folder.
  if (existsSync(file) && readFileSync(file).equals(data)) continue;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}
