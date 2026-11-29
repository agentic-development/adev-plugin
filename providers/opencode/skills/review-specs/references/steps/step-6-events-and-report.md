## Step 6: Emit Reviewer Events and Save Review Report

**6a. Emit one `reviewer_report` event per dispatched reviewer.** Severity is stamped at write time by the lib from `reviewers.yaml` domain config — skill prose MUST NOT compute or assert severity (cross-reference `lifecycle-event-log.spec.md § Severity-resolution helper`):

```bash
adev report --type reviewer \
  --spec "<spec-path>" \
  --step review \
  --reviewer "<reviewer.id>" \
  --verdict <reviewer.verdict> \
  [--notes "<reviewer.summary, ≤200 chars in practice>"] \
  --revision <spec-revision> \
  [--model-tier <model_tier> --model <model|none> [--model-reported <id>]]
```

Run one invocation per dispatched reviewer. `--verdict` is the reviewer's own verdict (`PASS` | `PASS_WITH_NOTES` | `FAIL`) — never `BLOCK`, which is reserved for the step-level consolidated verdict (Step 8). `--revision` reuses the same `<spec-revision>` value Step 0 read once from the spec's `revision:` frontmatter, so every `reviewer_report` event for this run folds into the same `currentState().steps.review.byRevision` bucket as the step-level events.

**Model flags.** Take `--model-tier` from this reviewer's entry in `adev governance reviewers` (`model_tier`), and `--model` from the value the Agent call actually passed (the dispatch entry's `model`, an alias such as `sonnet` under Claude Code), with `--model none` when the dispatch passed no `model` argument. Take `--model-reported` from the `Model:` line the reviewer ended its report with; leave it out when the line is missing or says `unknown`. Omit all three only when the envelope's `model_tier` is `null`. When the reviewer ran off its tier, the verb prints `MODEL_NOT_PASSED`, `MODEL_MISMATCH` or `MODEL_REPORTED_MISMATCH` to stderr: carry each into the review report's notes by code (6b). It is a warning and does not change any verdict. A reviewer dispatched without its plan entry's `model` costs more and can review differently from the tier that was assigned, so the report must say so.

`--notes` MUST NOT include API keys, tokens, file contents, or stack traces beyond the immediate error message (4 KB cap; truncated with a `NOTES_TRUNCATED` warning).

> Authority: `lib/cli/report.mjs` (`--type reviewer`) is the canonical implementation per `cli-driver-surface/lib-import-control-flow-extraction.spec.md`'s descriptive-reference rule. Do not re-introduce an inline `reportReviewer` import/loop here — `tests/skills-no-inline-node.test.mjs` and `hooks/pre-commit-no-inline-node.sh` guard the executable-pattern class, and the constitution's fenced-JS rule guards this descriptive-JS class.

**6b. Write the rendered review report** to a `.tmp` staging file adjacent to the spec, then commit it atomically. The `.review.md` artifact is now a presentation/audit artifact for human consumption; the canonical reviewer state lives in the lifecycle log.

**Atomic write protocol (per epic-85 / issue-496, same idiom `/adev:validate` uses for `.validate.md`):** Write the rendered report in two steps so that a session terminated mid-write never leaves a partial `.review.md` on disk:

1. Use the Write tool to write the full report body to `<spec-stem>.review.md.tmp` (note the `.tmp` suffix) — same directory as the spec.
2. Commit the artifact via the CLI:

```bash
adev artifact commit --spec <spec-path> --kind review
```

**Frontmatter must come first.** The first non-blank line of the report body MUST be the `---` frontmatter delimiter — before the `# Architecture Review:` heading and before any HTML comment. `adev/frontmatter-present` (severity: `error`) rejects a markdown body above the delimiter, and downstream readers that parse the frontmatter (including `lib/specify-revise.mjs`) cannot see fields in an artifact that opens with a heading. `adev artifact commit` enforces this and exits non-zero with `ARTIFACT_FRONTMATTER_NOT_FIRST`, leaving the `.tmp` in place for you to fix and re-run — write the frontmatter block, then the heading, then the body, then re-run the commit.

The verb resolves source (`<spec-path>.review.md.tmp`) and destination (`<spec-path>.review.md`) from the spec path, validates that the temp file exists, is non-empty (rejects zero-byte artifacts), and opens with frontmatter, then performs a same-directory `fs.renameSync` — atomic on POSIX. Until the commit step runs, the canonical `.review.md` either reflects the prior run or is absent; the new content is never partially observable. On any failure the verb exits non-zero with a diagnostic message and the temp file remains for inspection.

**Write-state suffix choice (`.tmp` not `.partial`).** Per the write-state suffix taxonomy invariant in `agent-reliable-state-artifacts/charter.md` (Invariant #10) and `incremental-artifact-writes.spec.md` Integration Point 4, the review report keeps `.tmp` (byte-level, ms-scale, never recovered) rather than `.partial` (artifact-level, minutes-to-hours, durable): the entire report is computed in memory and written in a single Write call, so there is no incremental-checkpoint surface for `.partial` to protect.

**6b-bis. Write the `.blockers.md` sidecar (BLOCK only).** When the consolidated verdict is BLOCK, build the findings array from the dispatched reviewers' output — each entry's finding text goes under the `prose` key, exactly as read (never paraphrased, never left empty when the reviewer's own field is labeled something else, e.g. "Finding:").

**`blocker_id` is built by the verb, not by you.** A reviewer LLM cannot compute a SHA-256 hash deterministically, so it emits only the SEMANTIC half (`finding_type`, `section_anchor`). Give each array entry `reviewer` (the dispatched reviewer's registry id), `finding_type`, `section_anchor`, and `prose`, and **omit `blocker_id`**: `adev blockers write` derives the canonical `blocker_id` from those four fields (`lib/blocker-id.mjs::buildBlockerId`). For every reviewer finding with severity `blocker`:

1. **Missing `finding_type`** on a BLOCK finding → log `LEGACY_REVIEWER_OUTPUT` advisory and exclude *only that finding* from the array — every other well-formed finding in the same round still goes into `.blockers.md` normally. The build skill's caller (e.g., `/adev:build --full`) falls through to the pre-loop sidecar+fail-loud path (no `/adev:specify --revise` dispatch) only when this exclusion leaves `.blockers.md` empty despite a BLOCK verdict; a partially-malformed round with at least one usable entry proceeds through the auto-retry loop as normal on that entry.
2. **Malformed `finding_type`** (not kebab-case, or `section_anchor`/`prose` empty) → the verb excludes that entry and reports an `INVALID_BLOCKER_ID` advisory in its output; treat the finding as legacy (same fallback as above).
3. **Missing `section_anchor`** → log `MISSING_SECTION_ANCHOR` advisory, include the entry with `section_anchor: (none)`. `/adev:specify --revise` then patches the spec body conservatively (it cannot pinpoint the implicated section).

Never accept a `blocker_id` supplied directly by a reviewer: do not copy it into the array, even if one is present and well-formed. The verb passes a supplied `blocker_id` through as-is, and one that did not come from `buildBlockerId` is not guaranteed reproducible across revisions, which would silently poison the auto-retry loop's addressed/persistent/new partition (adev-plugin-xf5d). Omit it and let the verb derive it from `finding_type` + `section_anchor`.

**`finding_class` / `remedy_ref` passthrough.** Unlike `blocker_id`, `finding_class` and `remedy_ref` ARE accepted directly from the reviewer: when a BLOCK finding carries a `finding_class` field (`defect` | `decision` | `external`) and, for `external`, a `remedy_ref`, copy both onto that finding's entry in the array unmodified — do not drop, rename, or normalize them while assembling it. For a `decision`-classed finding, also pass its `question` and `options` through unmodified, alongside `finding_class`. Never pass answer keys (`decision_choice`, `decision_note`, `decision_recorded`): answers are written only by `adev decisions record`. When `finding_class` is absent — including all legacy pre-amendment reviewer output produced before this field existed — omit the key from the entry entirely rather than inventing a value.

```javascript
// Reference only — this documents what adev blockers write / writeBlockers
// already does; do not reimplement the defaulting logic here.
import { writeBlockers } from '<ADEV_ROOT>/lib/blockers-writer.mjs';
```

`adev blockers write` (`lib/blockers-writer.mjs`'s `writeBlockers`) is the sole owner of the default/reject decision: an entry with no `finding_class` defaults to `defect` and logs a `FINDING_CLASS_DEFAULTED` advisory; an entry with a value outside the closed taxonomy, or containing an unsafe scalar character, is rejected back to `defect` with a `FINDING_CLASS_REJECTED` advisory. This step's only job is to not strip the field before the entry reaches that verb.

Write the sidecar:

```bash
adev blockers write --spec <specPath> --findings '<json-array>' --revision <specRevision> --json
```

For a large findings array, write it to a temp JSON file first and pass `--findings @<path>` instead of an inline literal. Entries are keyed by the derived `blocker_id`; each entry carries `section_anchor` per SA-1 to drive byte-identical preservation in `/adev:specify --revise`. Collisions (same `blocker_id` from two reviewers) are deduplicated with a `BLOCKER_ID_COLLISION` advisory in the verb's output. The SEC-3 redaction set is applied per prose blob; each blob is truncated at 8 KiB. Exit 2 with `BLOCKER_BODY_EMPTY` means a finding's prose rendered empty — the reviewer's finding text landed under the wrong key when this array was assembled; fix the mapping and retry, never paper over it with placeholder text.

The sidecar revision is included in the `.blockers.md` header so `/adev:specify --revise` can verify it matches the spec's current `revision:` frontmatter before producing rev N+1.

The `--json` output carries `externalRemedies` — one `{ blocker_id, section_anchor, remedy_ref }` per `external`-classed entry, with `remedy_ref` already rendered for display. The report's `## External Remedies` table (Step 5) is filled from exactly these values, so **when any BLOCK finding is `external`-classed, run this step before committing the report in 6b**, then write the table rows from `externalRemedies`. It also carries `decisionsRequired` and `decisionsRequiredTable`; when `decisionsRequiredTable` is non-empty, write it verbatim under `## Decisions Required` (Step 5), likewise before the 6b commit. The two steps are otherwise independent — the report commit never reads or clears `.blockers.md`.

**6b-ter. Heuristics on BLOCK: related prior lessons (BLOCK only).** After the sidecar is written, and only for findings whose `blocker_id` passed the aggregator's validation above, re-query the heuristics store for lessons past work recorded in this module, ranked so that any exact match on this blocker's identity sorts first.

A reviewer finding needs no synthesized key — its `blocker_id` already IS its canonical identity. Derive the recurrence key in inherited mode, one invocation per validated `blocker_id`:

```bash
adev heuristics signature --origin review-specs --blocker-id <blocker_id>
```

The verb hashes nothing here: it reuses the location-hash component of the `blocker_id` you pass, so one finding resolves to one identity across the retry loop and the store. Pass the `blocker_id` exactly as the reviewer emitted it. **Never** fall back to the derived-mode `--text` form with the finding's prose — that would mint a SECOND identity for a finding that already has one, and the entry stored under the inherited key would then be unreachable.

Then re-query the store with the key the verb printed:

```bash
adev heuristics retrieve --module <charter-module> --signature <sig> --tier summary --format text
```

Stdout is either rendered markdown blocks or the literal sentinel `__NONE__`.

`--signature` **ranks, it does not filter.** `retrieveHeuristics` takes exact signature matches off the top of the budget and then fills the remainder from the module and `_global` scopes by confidence, so a non-`__NONE__` result routinely carries entries that matched nothing about this blocker. On a project whose store holds only `_global` entries — or whose entries carry no `signature:` field at all — *every* returned entry is of that kind. The verb's output carries no per-entry match flag (`--format json` returns `{count, rendered}` and nothing else), so this step CANNOT isolate the matches, and must not present the result as though it could.

When the output is not `__NONE__`, inject the blocks into your BLOCK output under the heading `## Heuristics — related prior lessons (signature-ranked)`, prefixed with: "The following heuristics are lessons learned from past work in this module, ranked with any exact matches for this blocker first. They are not necessarily prior occurrences of this blocker. Use them as guidance, not as hard rules."

Derive the module slug from the spec's `charter:` frontmatter field — the same slug Step 0 uses. Do not pass `--injection-limit`: because `--signature` is present the verb applies the error-time cap itself. Do not read a limit out of `manifest.yaml` and do not hardcode one.

Skip this step silently, emitting nothing at all about heuristics, when the output is `__NONE__`, when either verb exits non-zero, or when the finding carried a `LEGACY_REVIEWER_OUTPUT` or `INVALID_BLOCKER_ID` advisory — a finding with no valid `blocker_id` has no identity to inherit, and there is nothing to fall back to. The step is advisory only: the BLOCK verdict and the `.blockers.md` sidecar are emitted unchanged either way, and this step never blocks, never retries a reviewer, and never edits the verdict.

- Feature spec at `.context-index/specs/features/<module>/<task>.md` gets its review at `.context-index/specs/features/<module>/<task>.review.md`
- Cross-cutting spec at `.context-index/specs/cross-cutting/<topic>.spec.md` gets its review at `.context-index/specs/cross-cutting/<topic>.review.md`

**Lifecycle tracking fields:** In the `.review.md` file, also record (this skill OWNS these fields; downstream skills MUST NOT parse them — they read `state.steps.review` from the lifecycle log instead):

- `last-reviewed-revision: <spec's current revision value>` — the spec's `revision` frontmatter field at the time of review.
- `file-sha: <PENDING>` — write a placeholder at this stage. The final hash is computed in Step 6c via the in-tree helper, after Step 7 has written the status update back to the spec.
