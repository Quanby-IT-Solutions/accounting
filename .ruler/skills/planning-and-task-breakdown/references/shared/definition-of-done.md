# Definition of Done

A standing, project-wide bar that every change must clear before it counts as done. Unlike acceptance criteria, which vary per task and answer "did we build the right thing?", the Definition of Done is the same every time and answers "is this finished to our standard?". Use it as the final gate in `planning-and-task-breakdown` and `verification-before-completion`.

> Accounting: the project's Definition of Done is the one in `docs/PRD.md`. It is merged into the checklist below under "Accounting (PRD Definition of Done)". Skills this file named upstream but accounting does not ship (`incremental-implementation`, `shipping-and-launch`, `code-simplification`, `documentation-and-adrs`, `observability-and-instrumentation`) are replaced by the nearest ported skill.

## Definition of Done vs. Acceptance Criteria

| | Acceptance Criteria | Definition of Done |
|---|---|---|
| Scope | Specific to one task or spec | Applies to every increment |
| Changes | Different for each item | Fixed and reused |
| Answers | "Did we build *this thing*?" | "Is it *ready*?" |
| Owner | Defined when planning the task | Defined once for the project |
| Example | "User can reset password via email link" | "Tests pass, no regressions, docs updated" |

The two are complementary. A task is done only when **its** acceptance criteria are met **and** the standing Definition of Done is satisfied. Skipping either leaves work that looks finished but is not.

## The Standing Checklist

Apply this to every change before declaring it done.

### Correctness
- [ ] All acceptance criteria for the task are met
- [ ] Code runs and behaves as intended, verified at runtime, not just compiled or typechecked
- [ ] New behavior is covered by tests that fail without the change and pass with it
- [ ] Existing tests still pass; no regressions introduced
- [ ] Edge cases and error paths are handled, not just the happy path

### Quality
- [ ] Code reveals intent through naming and structure; no comments needed to explain *what* it does
- [ ] No duplicated business logic
- [ ] No dead code, debug output, or commented-out blocks left behind
- [ ] Changes are scoped to the task; no unrelated refactors snuck in
- [ ] Linting and formatting pass

The depth behind these items lives in `code-review-and-quality` (the five-axis review).

### Integration
- [ ] Change works with the rest of the system, not just in isolation
- [ ] Config changes and feature flags are accounted for; no database migration or schema change exists (out of scope in accounting)
- [ ] Backward compatibility considered for any public interface or API change

### Documentation
- [ ] Public interfaces, APIs, and user-facing behavior are documented
- [ ] Decisions worth preserving are recorded (in accounting: a PRD decision row, `docs/DOMAIN-MODEL.md` for new setting keys, headers and files, and the `docs/TEMPLATE-SYNC.md` row for ports)
- [ ] Documentation describes the current state in timeless language, not the change history

### Ship-readiness
- [ ] Security implications reviewed for any untrusted input, auth, or data handling (see `security-hardening`)
- [ ] Logging in place for new critical paths, without secrets, buyer-link tokens or PDF URLs (see `error-handling-logging`, P14)
- [ ] Rollback path exists for anything risky (one concern per PR, revertable on its own; a flag can be switched back)
- [ ] The human has reviewed and approved before merge or deploy

### Accounting (PRD Definition of Done)
- [ ] Acceptance criteria pass; code and tests are merged into `electronic-invoicing`
- [ ] The SYNC-2 default-mode diff (`bash packages/e2e-web/baseline/default-mode-diff.sh`) is empty, or every line is explained in the PR (template ports)
- [ ] Existing tests pass **unmodified**, including the source-reading tests in `scripts/__tests__` (`bash scripts/ci-unit-tests.sh`)
- [ ] `pnpm lint:ws` (sherif) passes; any new workspace package uses `catalog:` versions
- [ ] No file under `packages/db/src/migrations/` changed and the schema diff is empty
- [ ] The production images (`apps/backend`, `apps/web`, `apps/ocr-worker`) still build
- [ ] The `docs/TEMPLATE-SYNC.md` row is updated, including any opt-in setting and its recommended value (template ports)
- [ ] The PR was reviewed and the docs are updated

## How to Apply

- **Per task**: confirm the Correctness and Quality sections before checking the task off.
- **Per feature**: confirm Integration and Documentation before considering the feature complete.
- **Per release**: the full checklist is the floor; `shipping-and-launch` adds the deploy-specific gates on top.

Tailor the list to the project once, then reuse it unchanged. A Definition of Done that is renegotiated every sprint is not a Definition of Done.

## Red Flags

- "It's done, I just haven't run it yet": unverified work is not done.
- "Tests pass" used as a synonym for done while docs, regressions, or runtime verification are skipped.
- A different bar applied depending on deadline pressure.
- Acceptance criteria treated as the whole bar, with no standing quality floor.
- "Done" declared before human review on changes that need it.
