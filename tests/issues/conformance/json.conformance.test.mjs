import { after } from "node:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { JsonAdapter } from "../../../lib/issues/json-adapter.mjs";
import { createTempDir, cleanupTempDir } from "../../helpers.mjs";
import { contractCases } from "./contract-cases.mjs";
import { identityCases } from "./identity-cases.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

// JsonAdapter refuses a root without .context-index/manifest.yaml, so every case gets a fresh one.
function jsonProject() {
  const tmp = createTempDir();
  dirs.push(tmp);
  mkdirSync(join(tmp, ".context-index"), { recursive: true });
  writeFileSync(join(tmp, ".context-index", "manifest.yaml"), "tasks:\n  backend: json\n");
  return tmp;
}

contractCases(() => new JsonAdapter(jsonProject()));

const T0 = "2026-11-01T00:00:00.000Z";

/** A json harness whose seed writes the board file the adapter reads. */
function jsonHarness() {
  const dir = jsonProject();
  const manager = new JsonAdapter(dir);
  return {
    manager,
    canMutate: true,
    references: true,
    seed(items) {
      const ids = {};
      for (const item of items) ids[item.key] = item.parentKey ? `${ids[item.parentKey] ?? `issue-${item.parentKey}`}.1` : `issue-${item.key}`;
      const byKey = new Map(items.map((item) => [item.key, item]));
      const link = (item, key) => (item.linkByAlias ? (byKey.get(key).aliases?.[0] ?? ids[key]) : ids[key]);
      const issues = items.map((item) => ({
        id: ids[item.key],
        title: `adev-fixture: ${item.key}`,
        status: "open",
        priority: 2,
        type: "task",
        notes: "",
        dependencies: (item.dependsOnKeys ?? []).map((key) => link(item, key)),
        ...(item.parentKey ? { parent_id: link(item, item.parentKey) } : {}),
        ...(item.aliases ? { aliases: item.aliases } : {}),
        ...(item.external_ref ? { external_ref: item.external_ref } : {}),
        created: T0,
        updated: T0,
      }));
      mkdirSync(join(dir, ".context-index", "tasks"), { recursive: true });
      writeFileSync(join(dir, ".context-index", "tasks", "tasks.json"), JSON.stringify({ version: 2, seq: 0, epics: [], issues }, null, 2));
      return ids;
    },
  };
}

identityCases(() => jsonHarness());
