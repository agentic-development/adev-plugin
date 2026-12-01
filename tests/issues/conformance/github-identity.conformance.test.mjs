/**
 * The shared identity cases against the github adapter over hand-built replay boards. The read
 * and pre-write cases run here; the cases that mutate (alias-addressed update, claim, release,
 * close, addDependency) need recorded mutations and are covered, with the same aliases, by
 * tests/issues/github/legacy-id-list.test.mjs and the per-verb suites in tests/issues/github/.
 * GitHub has no reference field, so the reference cases are skipped by the harness.
 */

import { after } from "node:test";
import { GithubAdapter } from "../../../lib/issues/github-adapter.mjs";
import { cleanupTempDir, createTempDir } from "../../helpers.mjs";
import { replayExec } from "../github/replay-transport.mjs";
import { buildBoard, issueNotFound } from "../github/fixtures/board.mjs";
import { identityCases } from "./identity-cases.mjs";

const dirs = [];
after(() => dirs.forEach(cleanupTempDir));

const manifest = { tasks: { backend: "github", github: { project: "https://github.com/orgs/acme/projects/7", repo: "acme/board" } } };

function githubHarness() {
  const harness = {
    manager: null,
    canMutate: false,
    references: false,
    seed(items) {
      const number = new Map(items.map((item, n) => [item.key, n + 1]));
      const ids = Object.fromEntries(items.map((item) => [item.key, `gh-${number.get(item.key)}`]));
      const specs = items.map((item) => ({
        number: number.get(item.key),
        issueType: "Task",
        title: `adev-fixture: ${item.key}`,
        ...(item.aliases?.length ? { fields: { legacy_id: item.aliases.join(" ") } } : {}),
        ...(item.parentKey ? { parent: { number: number.get(item.parentKey) } } : {}),
        ...(item.dependsOnKeys?.length ? { blockedBy: item.dependsOnKeys.map((key) => ({ number: number.get(key) })) } : {}),
      }));
      const dir = createTempDir();
      dirs.push(dir);
      harness.manager = new GithubAdapter(dir, manifest, { exec: replayExec([...buildBoard(specs), issueNotFound(99999)]) });
      return ids;
    },
  };
  return harness;
}

identityCases(() => githubHarness());
