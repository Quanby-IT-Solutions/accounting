---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".
argument-hint: <file-or-pattern>
---

# Web Interface Guidelines

Review files for compliance with Web Interface Guidelines.

## How It Works

1. Fetch the latest guidelines from the source URL below
2. Read the specified files (or prompt user for files/pattern)
3. Check against all rules in the fetched guidelines
4. Output findings in the terse `file:line` format

## Guidelines Source

Fetch fresh guidelines before each review:

```
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
```

Use WebFetch to retrieve the latest rules. The fetched content contains all the rules and output format instructions.

## Usage

When a user provides a file or pattern argument:
1. Fetch guidelines from the source URL above
2. Read the specified files
3. Apply all rules from the fetched guidelines
4. Output findings using the format specified in the guidelines

If no files specified, ask the user which files to review.

## Accounting

> Accounting: added for `apps/web` (AGT-2). The upstream review flow above is unchanged.

- Review only: report findings, don't apply them. A UI change (copy, colours, layout, error pages) in a template port needs product sign-off (PRD non-goals, D20, D21); file it as its own ticket.
- Also check accounting's screen rules (`docs/mobile-app-implementation-handoff.md` §3, `.ruler/project-rules.md`), and cite them by ID:
  - Loading, empty, denied, failed, offline and unconfirmed are distinct, visible states (P11); a session or workspace timeout shows a retry, not a sign-out (P01).
  - Money is shown exactly as the decimal string from the API, with its cents (P05). Business dates are Asia/Manila (P06). Invoice numbers keep leading zeros; the next number is labelled informational (P07).
  - Financial submit controls are disabled while pending and after a lost response until reconciled (P08).
  - "All branches" hides or disables issuance (P04). After a workspace switch, nothing from the old workspace is visible (P03).
  - Hidden pages and buttons follow page grants, never a displayed role name (PRD D6).
- Web E2E checks that a finding is fixed run with `pnpm --filter @repo/e2e-web e2e` (harness-owned Postgres container; never the shared database).
