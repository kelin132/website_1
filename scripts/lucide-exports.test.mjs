import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
async function* sourceFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.[cm]?[jt]sx?$/.test(entry.name)) yield path;
  }
}

test("every named Lucide icon import is exported by the production alias", async () => {
  const registry = await readFile(join(root, "src/lib/lucide-icons.ts"), "utf8");
  const exported = new Set([...registry.matchAll(/export\s*\{\s*default\s+as\s+(\w+)\s*\}/g)].map(match => match[1]));
  const missing = [];
  for await (const path of sourceFiles(join(root, "src"))) {
    const source = await readFile(path, "utf8");
    for (const statement of source.matchAll(/\bimport\s*\{([^}]+)\}\s*from\s*["']lucide-react["']/gs)) {
      for (const specifier of statement[1].split(",")) {
        const name = specifier.trim().split(/\s+as\s+/)[0];
        if (name && !name.startsWith("type ") && !exported.has(name)) missing.push(`${relative(root, path)}: ${name}`);
      }
    }
  }
  assert.deepEqual(missing, [], "Add each imported icon to src/lib/lucide-icons.ts, used by the Vite alias.");
});
