---
description: Always utilize project custom agents and skills for implementation tasks
globs: ["**/*"]
alwaysApply: true
---

# Agent & Skill Utilization Rule

## Rule: Always Use Matching Agents and Skills

Before starting any implementation, debugging, or review task, you MUST check and utilize the project's custom agents and skills.

### Skills

Skill sources live in `.ruler/skills/<name>/SKILL.md`. `pnpm dlx @intellectronica/ruler apply` copies them into each agent's native skills folder (`.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.gemini/skills/`, `.windsurf/skills/`, `.github/skills/`), which are git-ignored. Edit the sources, never the copies.

When a task matches a skill's trigger, **load that skill first** for specialized context before writing code. The accounting rules (`project-rules.md` and the per-area rule files) still win over any skill.

**Workflow skills:**

| Skill | Trigger |
|-------|---------|
| `spec-driven-development` | New feature or significant change with no spec; unclear requirements (PRD/DOMAIN-MODEL/TICKETS) |
| `planning-and-task-breakdown` | Breaking a spec or ticket into ordered, verifiable tasks |
| `test-driven-development` | Implementing any feature or bug fix, before writing implementation code |
| `systematic-debugging` | Any bug, test failure or unexpected behaviour, before proposing a fix |
| `verification-before-completion` | Before claiming work is done, fixed or passing, and before committing or opening a PR |
| `code-review-and-quality` | Reviewing a diff or PR, including your own |
| `ticket-to-pr-flow` | `docs/TICKETS.md`, GitHub issues, auto-drafted PRs |

**Stack skills:**

| Skill | Trigger |
|-------|---------|
| `drizzle-postgres` | Reading the schema, queries, relations (schema changes are out of scope) |
| `orpc-contracts` | API endpoints, Zod schemas, contract definitions |
| `nestjs-framework` | NestJS modules, controllers, services, guards, page grants |
| `better-auth` | Authentication, sessions, two-factor, auth hardening flags |
| `nextjs-app-router` | Pages, layouts, route handlers, the API proxy, RSC |
| `tailwind-shadcn` | Styling, UI components, themes |
| `tanstack-query-orpc` | Data fetching hooks, cache, workspace-scoped query keys |
| `turborepo-monorepo` | Workspace config, package management, turbo tasks |
| `testing-strategies` | Unit tests, e2e tests, mocking, test configuration |
| `error-handling-logging` | Exception filter, public errors, logging, redaction |
| `security-hardening` | Auth, CORS, input validation, secrets, opt-in hardening flags |
| `vercel-react-best-practices` | React/Next.js performance patterns |
| `web-design-guidelines` | UI review, accessibility, UX audit |
| `observability-sentry` | Opt-in Sentry, OpenTelemetry and PostHog; scrubbers and redaction lists |
| `redis-caching` | Optional Redis counters for auth rate limits and the API throttler |
| `mobile-store-release` | Mobile release builds, iOS privacy manifest, store privacy answers |

> Accounting: the template's `aws-infrastructure`, `docker-deployment`, `nginx-proxy` and `ci-cd-pipelines` skills describe its deploy stack (PRD D10) and are not ported; `mobile-store-release`, `redis-caching` and `observability-sentry` were added once MOB-1 to MOB-4, RED-1/RED-2 and OBS-3 to OBS-5 landed, rewritten for accounting (no RBAC cache, no account deletion); `grilling` is out of scope (AGT-2).

### Agents (`.claude/agents/`)

For substantial implementation tasks, **delegate to the matching agent**:

| Agent | Use For |
|-------|---------|
| `backend-developer` | NestJS backend work, oRPC endpoints with `@Implement`, services over the existing schema, page grants |
| `web-frontend-developer` | Next.js frontend, React components, oRPC + TanStack Query, workspace selection |
| `fullstack-developer` | Cross-layer tasks spanning contracts, backend and web |
| `code-reviewer` | Code reviews, the zero-impact rule and the P-rules |
| `devops-infra` | CI, GitHub Actions, Docker, on-prem/hybrid scripts, dev tooling |

### What NOT To Do

- Do NOT fix backend TypeScript errors without loading `nestjs-framework` or `orpc-contracts` skills
- Do NOT touch database code without loading `drizzle-postgres`, and never change the schema (`project-rules.md` §1)
- Do NOT implement frontend features without loading `nextjs-app-router` and `tailwind-shadcn` skills
- Do NOT claim completion without `verification-before-completion`
- Do NOT do everything in the main conversation when a specialized agent exists for the task
