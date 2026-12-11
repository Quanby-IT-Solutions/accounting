---
name: ticket-to-pr-flow
description: Turning accounting's docs/TICKETS.md into labelled GitHub issues and auto-drafted pull requests into electronic-invoicing. Use when importing tickets, setting up the PR-bot GitHub App, or working with the auto-draft-PR workflow. Triggers on tickets, TICKETS.md, GitHub Issues, draft PR, tickets-to-issues.
category: workflow
updated: 2026-12-07
---

# Ticket → PR Flow (accounting)

> Accounting: ported for AGT-2 with the GitHub Issues flow only (PRD D5, CI-5). The template's Linear flow (`tickets-to-linear.mjs`, `auto-draft-pr-linear.yml`) is not in this repo. PRs go to `electronic-invoicing`, not `dev`. The release-notes workflow (`release-changelog.yml`) is CI-8 and is not added yet.

One source file, `docs/TICKETS.md`, becomes GitHub issues. Pushing a branch named after an issue opens a draft PR into `electronic-invoicing` that closes the issue. See the README "From tickets to pull requests".

## Ticket format (`docs/TICKETS.md`)

Blocks are separated by `---`. A ticket block looks like this:

```markdown
**Title:** [EPIC-N] Short imperative name

**Epic:** `epic-key` · **Also touches:** `other-area`

**Problem / context:** ...
**User story:** As a ..., I want ... so that ...
**Acceptance criteria:**
- *Given* ..., *when* ..., *then* ...
**In scope:** / **Out of scope:** ...
**Technical notes:** Impact: class A/B/C/D/M (PRD "Impact classes"); template source; flag and default.
**Definition of done:** ...
**Dependencies:** ...
```

- `**Title:** [KEY] …` is required (`\[([A-Z0-9-]+)\]\s+(.+)`). The issue title is `[KEY] Title`.
- Labels applied: `ticket`, the epic, and each "Also touches" area. The body is prefixed with `> Generated from \`docs/TICKETS.md\``.
- Every ticket names its impact class, its template source and the accounting files it touches (PRD Definition of Ready). A new setting key is listed in `docs/DOMAIN-MODEL.md` with a default equal to today's behaviour before the ticket is ready.
- Edit `docs/TICKETS.md` only when the user asks for tickets.

## Create the issues (`scripts/tickets-to-issues.mjs`)

```bash
node scripts/tickets-to-issues.mjs docs/TICKETS.md --project <number> --project-owner Quanby-IT-Solutions --dry-run
```

- Uses the `gh` CLI. `--project` and `--project-owner` are required; `--repo owner/name` is optional. It creates labels (`--color 0075ca --force`), each issue (`gh issue create`), and adds it to the GitHub Project (`gh project item-add`; run `gh auth refresh -s project` once).
- **Idempotent:** it skips a ticket whose `[KEY] Title` already exists as an issue. Always run `--dry-run` first; drop it only when the user asks to create the issues.

## Branch and draft PR (`.github/workflows/auto-draft-pr.yml`)

```bash
gh issue develop <n> --base electronic-invoicing --checkout   # branch named <n>-<slug>
git push -u origin HEAD
```

> Accounting: the script's closing hint still prints `--base dev`; use `--base electronic-invoicing`.

- The workflow fires on push to `[0-9]+-**` branches, takes the leading issue number, and opens a draft PR into `electronic-invoicing` with body **`Closes #<n>`** and the issue's labels. It checks for an open PR on the branch first, so re-pushing never opens duplicates.
- PRs that carry an epic label from the template-sync package (`template-sync`, `ci-quality`, `deps`, `agent-rules`, `auth-hardening`, `api-hardening`, `observability`, `redis-optional`, `e2e`, `mobile`) also run the default-mode diff (`.github/workflows/default-mode-diff.yml`). Feature PRs don't.

## PR-bot GitHub App

The workflow mints a token with `actions/create-github-app-token`; its own `permissions` are `contents: read` (the App token carries the real grants).

| Kind | Name | Value |
|---|---|---|
| Variable | `PR_BOT_APP_ID` | the GitHub App ID |
| Secret | `PR_BOT_APP_PRIVATE_KEY` | the full private-key PEM |

App permissions: **contents: write, pull-requests: write, issues: write**. Without them the job fails harmlessly. Every third-party action stays pinned to a full commit SHA (CI-3).

## Notes

- One concern per PR, revertable on its own (PRD zero-impact rule 6). Keep PRs small and rebase often.
- Before marking a PR ready, follow `verification-before-completion`. For template ports, explain every line of the default-mode diff in the PR and update the `docs/TEMPLATE-SYNC.md` row.
- Accounting's docs cite ticket IDs on purpose (PRD D9), so `check-public-ids.sh` is not ported.
