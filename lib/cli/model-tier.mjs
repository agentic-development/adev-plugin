// `adev model-tier resolve --tier <fast|capable|reasoning> [--json]`
// `adev model-tier audit [--spec <p>] [--since <iso>] [--until <iso>] [--json]`
//
// Prints the model id a skill must pass as the Agent `model` argument for a
// dispatch at that tier. An Agent call without `model` silently inherits the
// orchestrator's session model, so skills resolve the tier here and pass the
// result instead of reading platform-context.yaml by hand.
//
// Output:
//   default  the model id on one line, or nothing when no tier is configured
//            (the caller then omits `model`)
//   --json   {requested, tier, model, source, warnings}
// Every fallback prints a warning code to stderr; stdout stays parseable.
//
// `audit` lists recorded dispatches that ran off their tier (see
// lib/model-tier-audit.mjs) and counts dispatch events that recorded no model.
// It is advisory: findings never change the exit code.
//
// Exit codes: 0 resolved or audited (including the unconfigured case and any
// findings), 1 usage error. Not a lifecycle step: exports no LIFECYCLE_STEP.

import { parseArgs } from "node:util";
import { loadModelTiers, resolveTierModel } from "../model-tiers.mjs";
import { auditDispatchModels } from "../model-tier-audit.mjs";

const USAGE = [
  "usage: adev model-tier resolve --tier <fast|capable|reasoning> [--json]",
  "       adev model-tier audit [--spec <p>] [--since <iso>] [--until <iso>] [--json]",
].join("\n");

const WARNING_TEXT = {
  MODEL_TIER_UNKNOWN: (r) => `unknown tier "${r.requested}"; resolving as capable`,
  MODEL_TIER_UNSET: (r) => `model_tiers.${r.tier} is not set; using the capable tier's model`,
  MODEL_TIERS_UNCONFIGURED: () =>
    "no model configured in .context-index/platform-context.yaml model_tiers; " +
    "omit the Agent model argument (the dispatch inherits the session model)",
};

export async function run({ projectRoot, argv }) {
  const sub = argv[0];
  if (sub === undefined || sub === "--help" || sub === "-h") {
    help();
    process.exit(sub === undefined ? 1 : 0);
  }
  if (sub === "audit") return runAudit(projectRoot, argv.slice(1));
  if (sub !== "resolve") {
    console.error(USAGE);
    console.error(`  unknown subcommand: ${sub}`);
    process.exit(1);
  }

  let values;
  try {
    ({ values } = parseArgs({
      args: argv.slice(1),
      options: { tier: { type: "string" }, json: { type: "boolean" } },
      allowPositionals: false,
    }));
  } catch (err) {
    console.error(USAGE);
    console.error(`  ${err.message ?? err}`);
    process.exit(1);
  }
  if (!values.tier) {
    console.error(USAGE);
    console.error("  --tier is required");
    process.exit(1);
  }

  const result = resolveTierModel(values.tier, loadModelTiers(projectRoot));
  for (const code of result.warnings) {
    console.error(`${code}: ${WARNING_TEXT[code](result)}`);
  }
  if (values.json) {
    console.log(JSON.stringify(result));
  } else if (result.model) {
    console.log(result.model);
  }
  process.exit(0);
}

function runAudit(projectRoot, args) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        spec: { type: "string" },
        since: { type: "string" },
        until: { type: "string" },
        json: { type: "boolean" },
      },
      allowPositionals: false,
    }));
  } catch (err) {
    console.error(USAGE);
    console.error(`  ${err.message ?? err}`);
    process.exit(1);
  }

  let result;
  try {
    result = auditDispatchModels(projectRoot, values);
  } catch (err) {
    if (err?.code !== "INVALID_DATE" && err?.code !== "INVALID_SPEC_PATH") throw err;
    console.error(err.message);
    process.exit(1);
  }

  if (values.json) {
    console.log(JSON.stringify(result));
    process.exit(0);
  }
  const unrecorded = Object.values(result.unrecorded).reduce((a, b) => a + b, 0);
  console.log(
    `dispatch-model audit: ${result.specs} spec(s), ${result.recorded} recorded dispatch(es), ` +
      `${result.mismatches.length} off tier, ${unrecorded} unrecorded`,
  );
  for (const m of result.mismatches) {
    const reported = m.reported ? `, reported ${m.reported}` : "";
    console.log(
      `  ${m.codes.join(",")}  ${m.spec}  ${m.subject}  ${m.tier}: expected ${m.expected}, ` +
        `passed ${m.passed ?? "none"}${reported}  ${m.ts}`,
    );
  }
  if (unrecorded > 0) {
    const parts = Object.entries(result.unrecorded).map(([e, n]) => `${e} ${n}`).join(", ");
    console.log(`  unrecorded (no dispatch_model on the event): ${parts}`);
  }
  process.exit(0);
}

export function help() {
  console.log(USAGE);
}
