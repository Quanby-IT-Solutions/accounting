import { createAuth } from "./config.js"

/**
 * Entry point for the Better Auth CLI (`pnpm auth:generate`), which loads a
 * file that exports `auth`. Nothing in the app imports this; the app goes
 * through `getAuth()`. Ported from the template (DEP-1).
 *
 * The CLI writes `packages/auth/auth-schema.generated.ts` (git-ignored), a
 * reference to diff against `packages/db/src/schema.ts` after an upgrade. It
 * never replaces that schema, and it doesn't connect to the database.
 */
export const auth = createAuth()
