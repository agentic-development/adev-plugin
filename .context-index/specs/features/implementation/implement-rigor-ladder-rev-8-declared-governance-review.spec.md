---
partial_schema: implement@1
charter: implementation
kind: skill
status: implemented
risk_level: medium
revision: 2
charter-revision: 1
amends: .context-index/specs/features/implementation/implement-rigor-ladder.spec.md
target-revision: 8
created: 2026-12-06
updated: 2026-12-06
source-manifest:
  sha: "1a55ea6"
  files:
    - .context-index/adrs/0020-implement-rigor-ladder.md
    - docs/cli-reference.md
    - docs/concepts.md
    - lib/implement/review-depth.mjs
    - skills/implement/graduated-review-depth.md
    - skills/implement/references/lite-mode.md
    - skills/plan/references/steps/step-5-write-the-plan.md
    - tests/cli/implement-resolve-depth.test.mjs
    - tests/evals/implement-rigor-ladder/replay-distribution.mjs
    - tests/evals/implement-rigor-ladder/replay-distribution.test.mjs
    - tests/evals/implement-rigor-ladder/results/distribution.json
    - tests/lib/implement/review-depth-tripwire.test.mjs
    - tests/skills/implement-rigor-ladder.test.mjs
    - tests/skills/tripwire-noise-skill-text.test.mjs
  computed-at: "2026-12-06T21:42:55.996Z"
adr: .context-index/adrs/0020-implement-rigor-ladder.md
relates-to:
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md
  - .context-index/specs/features/implementation/implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md
---

# Amendment: Skill Spec: Implement Rigor Ladder (lite / quick / full) (targeting rev 8)

> This spec **amends** `.context-index/specs/features/implementation/implement-rigor-ladder.spec.md` targeting revision 8.
> The base spec is immutable; this artifact carries the delta and is
> reviewed, planned, and validated on its own lifecycle.
>
> Revisions 6 (`implement-rigor-ladder-rev-6-content-aware-tripwire.spec.md`) and 7 (`implement-rigor-ladder-rev-7-tripwire-noise-sources.spec.md`) are the current behaviour this amendment changes. "Rev-6 rule N" means rule N of rev-6's "Behavioral Delta: BEH-7"; "the classifier" means `classifyUndeclaredPath` in `lib/implement/review-depth.mjs` as rev-6 and rev-7 define it.

## Amendment Rationale

Revision 7 settled governance edits by declaration: a plan that will edit its spec, a charter, an ADR or `manifest.yaml` declares the file (BEH-19), so the tripwire never sees it as undeclared. But only the `sensitive-path` and `boundary` floor legs read declared paths. A declared `.context-index/` file raises nothing, so a `lite` task that declares its spec or an ADR is never reviewed per task. ADR 0020 records this as an open item, and revision 7's own run shows it: Task 6 edited ADR 0020 and its spec at `lite`, and the run had no per-task or final reviewer.

Rev-7's remedy and its integrity rule pull in opposite directions. Declaring a governance edit removes the review that the undeclared edit would have triggered. The more faithfully a planner follows BEH-19, the less governance work is reviewed.

Two fixes were considered:

1. **Deny `lite` at the provisional pass** to any task that declares a `.context-index/` path. This is simple and settles depth before the task runs. But plans often declare the implemented spec or its charter only to move a `Status` cell or the spec's `status`, which rev-6 calls bookkeeping. Under this fix, declaring such a file would cost a review that leaving it undeclared would not, which punishes the declaration BEH-19 asks for. Of the 503 provisionally-`lite` tasks in the rev-7 EV-5 corpus, 40 declare a context-index path: 18 a spec, 11 a charter, 9 an ADR.
2. **Classify declared context-index edits by content at the tripwire**, as undeclared ones already are. Bookkeeping stays `lite`; any other change escalates to `quick`.

This amendment takes fix 2. A declared and an undeclared governance edit then get the same review. The leg name records whether the plan knew about the edit.

## Behavioral Delta

### Behavioral Delta: BEH-7

This change applies to the tripwire's per-path classification step (rev-6 BEH-7, "every touched path outside the declared set is classified"). The floor pass, the lite grant, the provisional pass and the classifier's rules are unchanged.

- **Declared context-index records are classified.** In the tripwire, after Output Contract K's exclusion, each touched record whose path is in the task's declared set is classified with the classifier when either holds:
  - its path has a segment that lowercases to `.context-index` and does not start with the repo-root `tests/`; or
  - its path is the run's plan file or that plan's `.routing.json` sidecar (rev-6 rule 3's paths).

  A `governance-artifact` or `special-entry` class adds the tripwire leg **`declared-governance`**. Any other class (`exempt`, `advisory`) adds no leg. The record is not counted in `undeclared_count` and not listed in `undeclared_paths`, since it is declared.
- **Other declared records** are not classified, as before.
- **Undeclared records** are classified exactly as rev-6 and rev-7 state, with legs `governance-artifact` and `special-entry`.
- **Effect.** `declared-governance` behaves like the other two tripwire legs:
  - it gives `quick` with `floor_cap: null` and never `full`;
  - when a floor leg also holds, it is recorded in `floor_legs` after the floor's legs;
  - it appears in the `LITE_TRIPWIRE_ESCALATED` warning's `legs`;
  - the tripwire's `source` is `lite-tripwire` and `escalated_from` is `lite`.

  The legs are recorded in first-seen order over the touched records, and each leg at most once. A task can therefore carry `governance-artifact` and `declared-governance` together.
- **Bookkeeping stays `lite` when declared.** These classify `exempt` under the classifier's existing rules, so their declared form adds no leg:
  - the implemented spec moving `review-passed` → `implemented`, with its `updated` and `source-manifest`;
  - `drift_detected: true` on any spec;
  - a forward `Status` cell in the implemented spec's charter;
  - a lifecycle-log append made only of valid `spec_amended` or `code_drift_detected` events.

  Anything under that context index's `research/`, `hygiene/blockers/` or `hygiene/recoveries/` classifies `advisory`, so its declared form adds no leg either.
- **Unchanged.**
  - A task whose provisional pass did not resolve `lite` is unaffected; it is already reviewed at `quick` or `full`.
  - Output Contract K's exclusion of the task's own lifecycle log (a status-`M` record) still runs first, so that record is never classified, declared or not.

### Output Contract (delta)

- In `lib/implement/review-depth.mjs`, the tripwire (`liteTripwire`) classifies declared records as above. `classifyUndeclaredPath` keeps its name, signature, rules and result shape. Its doc comment states that the tripwire also calls it on declared context-index records.
- The module header comment's tripwire step (5) and `resolveImplementReviewDepth`'s doc comment name the `declared-governance` leg.
- `resolve-depth --pass final` output and the `review_depth_resolved` event are unchanged in shape. `floor_legs` may now hold `declared-governance`. No event schema enumerates leg names, so none changes.
- Skill text names the new leg and states that declaring a governance file does not exempt its edit:
  - in `skills/implement/graduated-review-depth.md`, the tripwire paragraph and the `quick` destination list;
  - in `skills/implement/references/lite-mode.md`, §3.
- `skills/plan/references/steps/step-5-write-the-plan.md` replaces "A declared file is settled at implement's provisional pass, while an undeclared one surfaces only when the `lite` tripwire escalates the finished task" with this statement: declaring a sensitive path settles the task's depth at the provisional pass; a declared governance file is still reviewed when a `lite` task changes more than its bookkeeping; declaring it keeps the plan's file list honest and the leg name shows the plan expected it. **Cross-charter note:** that file belongs to the planning module (`.context-index/specs/features/planning/charter.md`). This amendment changes only that sentence, and the planning charter is not edited.
- `docs/concepts.md`'s tripwire bullets and `docs/cli-reference.md`'s `floor_legs` line and `resolve-depth` final-pass paragraph name the leg and the rule.
- Provider mirrors are regenerated with `node scripts/sync-provider-skills.mjs`.
- **Governance.** ADR 0020 gains a revision-8 section. It records the leg, why fix 1 was rejected, and the measured EV-5 figures. It also marks the revision-7 open item as resolved.

### Superseded clauses

- Rev-7 DEC-1's rationale that a declared file "is settled at the provisional pass instead of tripping" holds for sensitive paths only. For governance files, declaration no longer avoids the tripwire; it changes only the leg name. DEC-1's decision ("declare them") stands, and rev-7 BEH-19 stays the requirement to declare. Its reason changes: declaring keeps the edit reviewed and visible as expected; it does not move the review to the provisional pass.
- Rev-7 BEH-7's "Unchanged" bullet, "The remedy for each is to declare the file in the task's `**Files:**` block": declaring is still what BEH-19 asks for, but it is no longer a remedy that avoids review. A declared change to any of those files that is not bookkeeping escalates with leg `declared-governance`.
- Rev-6 BEH-7's "Declared paths are subject only to the `sensitive-path` and `boundary` legs": declared context-index paths, the run's plan file and its routing sidecar are now also classified, as stated above.
- Rev-6 BEH-7's Result table and the sentence after it, which name "the two new legs" (`governance-artifact` and `special-entry`): there are now three tripwire-only legs, with `declared-governance` the third. The table's `governance-artifact and/or special-entry` row and its `with or without the two new legs` row read as covering all three. `declared-governance` likewise never reaches `resolveFloor` or `LITE_CAP_LEGS` and never produces `full`.
- ADR 0020's revision-7 open item ("a declared governance edit does not raise depth") is resolved by this amendment.

The rev-6 and rev-7 specs are immutable amendments and are not edited in place; ADR 0020's revision-8 section records the change.

### Evaluation (delta)

- **EV-5.**
  - `replay-distribution.mjs`'s `tripOutcome` applies the same rule to declared records. A declared record in the territory above that classifies `governance-artifact` or `special-entry` adds the leg `declared-governance` and an `offending` entry with that cause.
  - `tripOutcome` (currently a module-private `function` at `replay-distribution.mjs:320`) becomes a named export, so the tests can call it directly.
  - `tripSource` returns `declared-governance` first when every offending entry has cause `declared-governance`. Otherwise it applies the six rev-7 sources, in their existing order (`figures-spec`, `own-lifecycle-add`, `special-entry`, `implemented-spec-body`, `governance-config`, `other-context-index`), to only the offending entries whose cause is not `declared-governance`. The filter matters because three of the rev-7 checks match on `o.path` regardless of `o.cause`, and the last returns `other-context-index` unconditionally, so a declared ADR, spec or charter edit would otherwise take a rev-7 attribution. A task with a declared-governance entry and an undeclared offending path keeps its rev-7 attribution.
  - The `TRIP_SOURCES` array gains the key `declared-governance`, placed last, so `results/distribution.json`'s `trip_sources` has seven keys in that order.
  - `results/distribution.json` is regenerated with `node tests/evals/implement-rigor-ladder/replay-distribution.mjs --ref HEAD`, run from the repository root with the `liteTripwire` change committed, so `HEAD` is that commit and the regenerated file's `head` field records it. The command writes the file and must exit 0.
  - The release target is unchanged: `lite` ≥ 45%, `full` ≤ 20% (`TARGET` in `replay-distribution.mjs`). Two existing checks enforce it on the regenerated figures. The script exits 1 with `EV5_TARGET_MISSED` when the target is missed. The test "the committed results/distribution.json has trip_sources with the six keys" in `replay-distribution.test.mjs` asserts `d.shares.lite >= 0.45 && d.shares.full <= 0.2` on the committed file. Expected, informational only: final `lite` falls from 69.6% to no lower than about 61.9% (about 7.7 points), since the declaring tasks with history move one-hot and the raised matched trip rate also reaches the 113 provisionally-`lite` tasks without history through the corpus rate. No check reads this bound; the release target above is the gate.
- **Tests.**
  - `tests/lib/implement/review-depth-tripwire.test.mjs` gains the resolver cases in the Acceptance Criteria.
  - `tests/cli/implement-resolve-depth.test.mjs`, in the `adev implement resolve-depth: the rigor ladder` block, gains a case modelled on "final pass escalation reports LITE_TRIPWIRE_ESCALATED in warnings and records source lite-tripwire". It sets up a fixture that declares an ADR under `.context-index/adrs/`, dispatches the task with `--lite`, edits the ADR, and runs `adev implement resolve-depth --pass final --lite`. It asserts `depth` is `quick`, `source` is `lite-tripwire`, and `floor_legs` is `["declared-governance"]`. It also asserts that the single `LITE_TRIPWIRE_ESCALATED` warning's `legs` includes `declared-governance`, and that the `review_depth_resolved` event with `pass` `final` in the run log has `floor_legs` `["declared-governance"]`.
  - `tests/evals/implement-rigor-ladder/replay-distribution.test.mjs` gains:
    - a `tripOutcome` case for a declared ADR edit;
    - a `tripOutcome` case for a declared charter status-only edit;
    - a `tripSource` case where only declared ADR entries are offending, which returns `declared-governance` and not `governance-config`;
    - a `tripSource` case where a `declared-governance` entry sits with an undeclared `governance-config` path, which returns `governance-config`.
  - The existing test "the committed results/distribution.json has trip_sources with the six keys" is renamed to say seven keys. Its `Object.keys(d.trip_sources)` assertion gains `declared-governance` as the last key, and its release-target assertion stays as it is.
  - A skill-text assertion checks that `graduated-review-depth.md`, `lite-mode.md`, `docs/concepts.md` and `docs/cli-reference.md` name `declared-governance`, and that `step-5-write-the-plan.md` no longer contains "A declared file is settled at implement's provisional pass". It goes in `tests/skills/tripwire-noise-skill-text.test.mjs`.

### Failure Modes (rows added)

| Condition | Behavior | Recovery |
|---|---|---|
| A `lite` task declares an ADR, `manifest.yaml`, `constitution.md`, a file under `governance/`, or another spec, and changes it | `quick`, leg `declared-governance` | Address findings |
| A `lite` task declares its spec or charter and changes only bookkeeping | Stays `lite`; nothing listed | None |
| A `lite` task declares its spec and changes its body | `quick`, leg `declared-governance` | Address findings |
| A `lite` task declares a research note and writes it | Stays `lite`; nothing listed | None |
| A `lite` task edits one declared and one undeclared governance file | `quick`, legs `governance-artifact` and `declared-governance` in first-seen order | Address findings |

### Out of Scope

- Denying `lite` at the provisional pass for declared governance paths (fix 1 above).
- Classifying declared paths outside the context index, including declared symlinks and gitlinks elsewhere in the tree.
- Renaming `classifyUndeclaredPath`.
- Changing `check-declared`, the classifier's rules, or what counts as bookkeeping.

### Actionable Task Map (rows added)

| Task | Description | Complexity |
|---|---|---|
| T28 | `liteTripwire` classifies declared context-index, plan and sidecar records; leg `declared-governance`; header and doc comments; resolver tests per Acceptance Criteria | small |
| T29 | `replay-distribution.mjs`: `tripOutcome` declared-record rule and `tripSource` source; its tests; `results/distribution.json` regenerated; ADR 0020 revision-8 section with the measured figures and the open item closed | small |
| T30 | Skill text (`graduated-review-depth.md`, `lite-mode.md`, `step-5-write-the-plan.md`), docs (`concepts.md`, `cli-reference.md`), the skill-text test, provider mirrors regenerated | small |

## Decisions of Record

- **DEC-1** — Deny `lite` at the provisional pass, or classify declared edits at the tripwire? → **Classify at the tripwire.** Denying up front would make declaring a bookkeeping edit cost a review that leaving it undeclared does not. That would push planners away from BEH-19. Classifying by content gives a declared and an undeclared edit the same depth.
- **DEC-2** — A new leg name, or reuse `governance-artifact`? → **A new leg, `declared-governance`.** The depth is the same either way. The name tells a planned governance edit from an unplanned one. Its readers are the EV-5 replay's `trip_sources["declared-governance"]` tally (computed from git history by `tripSource`), quoted by ADR 0020's revision-8 section, and the `floor_legs` of each final-pass `review_depth_resolved` event and the `LITE_TRIPWIRE_ESCALATED` warning, which the operator sees at the tripwire. No retro step reads `floor_legs` today; adding one is out of scope.

## Acceptance Criteria

- [ ] **Declared governance edit escalates.** `resolve-depth --pass final` on a provisionally-`lite` fixture task that declares `.context-index/adrs/0001-x.md` and modifies its body resolves `quick`, with `source: lite-tripwire`, `escalated_from: lite`, `floor_cap: null`, and `floor_legs: ["declared-governance"]`. The same holds for a declared, modified `manifest.yaml` under `.context-index/`, and for a declared implemented spec whose body changes.
- [ ] **Declared bookkeeping stays lite.** The same task stays `lite`, with no `floor_legs` and no `undeclared_count`, when its only declared context-index change is either of these:
  - the implemented spec's `status` going `review-passed` → `implemented`, with `updated`;
  - its charter's `Status` cell going `—` → `implementing`.
- [ ] **Declared advisory stays lite and unlisted.** A declared, added file under `.context-index/research/` leaves the task `lite`, with no `undeclared_count`.
- [ ] **Plan file.** A task that declares the run's plan file and modifies it resolves `quick` with leg `declared-governance`.
- [ ] **Both legs.** A task that modifies a declared ADR and an undeclared ADR resolves `quick` with both `declared-governance` and `governance-artifact` in `floor_legs`, in the order the touched records list them. A task that also touches a declared sensitive path resolves `quick` with `floor_cap: "quick"` and `sensitive-path` first.
- [ ] **Outside the territory.** A declared, modified `lib/x.mjs` and a declared `tests/fixtures/.context-index/specs/x.spec.md` add no leg.
- [ ] **Unchanged elsewhere.** Every existing `review-depth-tripwire`, `classify-undeclared-path` and provisional-pass test passes unchanged. A task whose provisional pass resolved `quick` is unaffected by a declared ADR edit.
- [ ] **Replay.**
  - `tripOutcome` gives `quick` with leg `declared-governance` for a declared ADR edit, and `lite` for a declared charter status-only edit.
  - `tripSource` attributes a task with only `declared-governance` offending entries to `declared-governance`.
  - The regenerated `distribution.json` meets the release target.
- [ ] **Text.** The skill-text assertions in Evaluation pass, and provider mirrors match the regenerated output.
