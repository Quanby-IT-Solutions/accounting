---
name: verification-before-completion
description: Use when about to claim work is complete, fixed, or passing, before committing or creating PRs - requires running verification commands and confirming output before making any success claims; evidence before assertions always
---

# Verification Before Completion

## Overview

**Core principle:** Evidence before claims, always.

**Violating the letter of this rule is violating the spirit of this rule.**

## The Iron Law

```
NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE
```

If you haven't run the verification command in this message, you cannot claim it passes.

## The Gate Function

```
BEFORE claiming any status or expressing satisfaction:

1. IDENTIFY: What command proves this claim?
2. RUN: Execute the FULL command (fresh, complete)
3. READ: Full output, check exit code, count failures
4. VERIFY: Does output confirm the claim?
   - If NO: State actual status with evidence
   - If YES: State claim WITH evidence
5. ONLY THEN: Make the claim

Skip any step = lying, not verifying
```

## Accounting Verification Commands

> Accounting: added for AGT-2. These are the commands that prove a claim in this repo. None of them touch the configured (shared, production) `invoicing` database.

**Targeted checks** (README "Verification"; they compile code or use mocked data):

```bash
pnpm --filter @repo/contracts typecheck
pnpm --filter @repo/backend typecheck
pnpm --filter @repo/web exec next typegen
pnpm --filter @repo/web typecheck
node --test scripts/__tests__/electronic-invoicing-scope.test.mjs scripts/__tests__/user-route-access.test.mjs scripts/__tests__/setup-onboarding.test.mjs scripts/__tests__/offline-invoice-shell.test.mjs
pnpm --filter @repo/backend exec jest --runInBand --runTestsByPath src/modules/v1/setup/setup-invoice-scope.spec.ts src/modules/v1/users/users-invoice-scope.spec.ts
```

**Unit tests, exactly as CI runs them** (package `node --test` suites, web Vitest, backend Jest and `scripts/__tests__`, with no database connection and the quarantined tests in `.github/ci-quarantine.txt` skipped):

```bash
bash scripts/ci-unit-tests.sh
```

**Web e2e** (Playwright against a stack the harness builds, with its own throwaway Postgres container; Docker required):

```bash
pnpm --filter @repo/e2e-web e2e
```

**Template ports only** (default-mode diff, zero-impact rule 1): compare the PR's merge base and head on the harness-owned stack. A non-empty diff is not a failure, but every line must be explained in the PR.

```bash
bash packages/e2e-web/baseline/default-mode-diff.sh
```

Also, as the change requires: `pnpm lint && pnpm typecheck`, `pnpm format` (check only), `pnpm lint:ws` after dependency changes, and `pnpm --filter @repo/e2e-web backend-e2e` for the backend `test/*.e2e-spec.ts` specs (never `test:e2e` directly).

**Never use as verification:** `pnpm db:push`, `db:seed`, `db:fresh`, `db:migrate` or any `pnpm --filter @repo/db push|seed|fresh|drop|migrate` against a configured database. The root commands refuse databases named in `SEED_PROTECTED_DATABASES` (default `invoicing`) and `NODE_ENV=production`; the package-level ones are not guarded at all. Never set `SEED_ALLOW_PROTECTED_DATABASE`.

**Accounting-specific claims:**

| Claim | Requires |
|-------|----------|
| Existing tests still pass | The run above, with `scripts/__tests__/**`, `packages/*/test/**` and `apps/backend/**/*.spec.ts` **unmodified** (`git diff --stat` shows no existing test file) |
| Default mode unchanged (template port) | `default-mode-diff.sh` output, empty or every line explained |
| Database untouched | `git diff --stat -- packages/db/src/migrations packages/db/src/schema.ts` is empty |
| Dependency change is clean | `pnpm lint:ws` passes |

## Common Failures

| Claim | Requires | Not Sufficient |
|-------|----------|----------------|
| Tests pass | Test command output: 0 failures | Previous run, "should pass" |
| Linter clean | Linter output: 0 errors | Partial check, extrapolation |
| Build succeeds | Build command: exit 0 | Linter passing, logs look good |
| Bug fixed | Test original symptom: passes | Code changed, assumed fixed |
| Regression test works | Red-green cycle verified | Test passes once |
| Agent completed | VCS diff shows changes | Agent reports "success" |
| Requirements met | Line-by-line checklist | Tests passing |

## Red Flags - STOP

- Using "should", "probably", "seems to"
- Expressing satisfaction before verification ("Great!", "Perfect!", "Done!", etc.)
- About to commit/push/PR without verification
- Trusting agent success reports
- Relying on partial verification
- Thinking "just this once"
- Tired and wanting work over
- **ANY wording implying success without having run verification**

## Rationalization Prevention

| Excuse | Reality |
|--------|---------|
| "Should work now" | RUN the verification |
| "I'm confident" | Confidence ≠ evidence |
| "Just this once" | No exceptions |
| "Linter passed" | Linter ≠ compiler |
| "Agent said success" | Verify independently |
| "I'm tired" | Exhaustion ≠ excuse |
| "Partial check is enough" | Partial proves nothing |
| "Different words so rule doesn't apply" | Spirit over letter |

## Key Patterns

**Tests:**
```
✅ [Run test command] [See: 34/34 pass] "All tests pass"
❌ "Should pass now" / "Looks correct"
```

**Regression tests (TDD Red-Green):**
```
✅ Write → Run (pass) → Revert fix → Run (MUST FAIL) → Restore → Run (pass)
❌ "I've written a regression test" (without red-green verification)
```

**Build:**
```
✅ [Run build] [See: exit 0] "Build passes"
❌ "Linter passed" (linter doesn't check compilation)
```

**Requirements:**
```
✅ Re-read plan → Create checklist → Verify each → Report gaps or completion
❌ "Tests pass, phase complete"
```

**Agent delegation:**
```
✅ Agent reports success → Check VCS diff → Verify changes → Report actual state
❌ Trust agent report
```

## When To Apply

**ALWAYS before:**
- ANY variation of success/completion claims
- ANY expression of satisfaction
- ANY positive statement about work state
- Committing, PR creation, task completion
- Moving to next task
- Delegating to agents

**Rule applies to:**
- Exact phrases
- Paraphrases and synonyms
- Implications of success
- ANY communication suggesting completion/correctness
