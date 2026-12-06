// The provisional-pass input object for resolveImplementReviewDepth(), built
// in one place for both `adev implement resolve-depth` and the lite exclusion
// in `adev implement batches`. batches keeps a task out of every batch exactly
// when resolve-depth would grant it lite, so any input the two assembled
// differently could put a lite task in a subagent batch.

import { codedError } from "../errors.mjs";
import { lookupRoutingEntry, sidecarPathFor } from "../plan-routing-sidecar.mjs";
import { sameTaskId } from "../plan-task-id.mjs";
import { readTaskFiles } from "../test-strategies/task-files.mjs";

/**
 * The routing entry for `taskId` in `entries`, matched exactly first and then
 * by sameTaskId(), or undefined when none matches.
 *
 * @param {object[]} entries
 * @param {string} taskId
 * @returns {object|undefined}
 */
function findRoutingEntry(entries, taskId) {
  return entries.find((e) => e?.task_id === taskId) ?? entries.find((e) => sameTaskId(e?.task_id, taskId));
}

/**
 * findRoutingEntry(), throwing ROUTING_ENTRY_MISSING when no entry matches.
 *
 * @param {object[]} entries
 * @param {string} taskId
 * @param {string} planPath
 * @returns {object}
 */
function routingEntryFrom(entries, taskId, planPath) {
  const found = findRoutingEntry(entries, taskId);
  if (!found) {
    throw codedError(
      "ROUTING_ENTRY_MISSING",
      `ROUTING_ENTRY_MISSING: no entry for task_id '${taskId}' in ${sidecarPathFor(planPath)} at run_base — re-run /adev:route`,
    );
  }
  return found;
}

/**
 * The resolver input for one task's provisional pass, from governance read at
 * run_base (loadGovernanceAtRunBase()) and the task's declared files as the
 * floor's path input.
 *
 * Lite cannot be decided from a routing sidecar the run is not pinned to, so
 * with none committed at run_base the grant is denied as `no-routing-entry`.
 * With `requireRoutingEntry`, a task missing from the run_base sidecar throws
 * ROUTING_ENTRY_MISSING, and with no sidecar at run_base the working-tree
 * entry is used for quick/full resolution (lookupRoutingEntry(), which throws
 * when absent). Without it, a missing entry is undefined, which never grants
 * lite.
 *
 * `--tier lite` authorizes through `liteFlag` alone, so `tierFlag: "lite"` is
 * passed on as no tier: the baseline then reads the policy exactly as with no
 * `--tier`.
 *
 * The spec file is never opened: `specPath` is passed on as a string only, for
 * the final pass's own-lifecycle-log exclusion.
 *
 * @param {object} input
 * @param {string} input.projectRoot
 * @param {string|null} [input.specPath]
 * @param {string} input.planPath
 * @param {string} input.taskId
 * @param {{ policies: object|null, sensitivePaths: string[], boundaryCheck: (paths: string[]) => boolean, routingEntries: object[]|null }} input.governance
 * @param {boolean} [input.liteFlag=false] - lite authorization from the caller (`--lite`)
 * @param {string|null} [input.tierFlag=null] - the explicit `--tier`, if any
 * @param {boolean} [input.parallel=false]
 * @param {boolean} [input.requireRoutingEntry=false]
 * @returns {Promise<object>} the input for resolveImplementReviewDepth({ ..., pass: "provisional" })
 */
export async function provisionalResolverInputs({
  projectRoot,
  specPath = null,
  planPath,
  taskId,
  governance,
  liteFlag = false,
  tierFlag = null,
  parallel = false,
  requireRoutingEntry = false,
}) {
  const sidecarAtRunBase = governance.routingEntries !== null;
  let routingEntry;
  if (!requireRoutingEntry) {
    routingEntry = findRoutingEntry(governance.routingEntries ?? [], taskId);
  } else if (sidecarAtRunBase) {
    routingEntry = routingEntryFrom(governance.routingEntries, taskId, planPath);
  } else {
    routingEntry = lookupRoutingEntry(planPath, taskId);
  }

  const { targetPaths: declaredFiles } = await readTaskFiles(planPath, taskId);

  return {
    spec: { specPath },
    task: { id: taskId, declared_files: declaredFiles },
    routingEntry,
    tierFlag: tierFlag === "lite" ? null : (tierFlag ?? null),
    liteFlag: liteFlag === true || tierFlag === "lite",
    parallel: parallel === true,
    liteUnavailable: sidecarAtRunBase ? null : "no-routing-entry",
    policies: governance.policies ?? {},
    boundaryCrossing: governance.boundaryCheck(declaredFiles),
    boundaryCheck: governance.boundaryCheck,
    targetPaths: declaredFiles,
    sensitivePaths: governance.sensitivePaths,
    projectRoot,
    pass: "provisional",
  };
}
