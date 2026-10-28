import { SetMetadata } from "@nestjs/common"

import type { AppRoutePath } from "@repo/contracts"

export const REQUIRED_PAGE_ACCESS = "company:required-page-access"
export type PageAccessRequirement =
	| { routes: readonly AppRoutePath[] }
	| { setupField: "step" | "module"; source: "body" | "params" }
	| { customerMutation: true }

/** Action permissions are explicit; shared lookup GETs do not inherit page restrictions. */
export const RequireAnyPage = (...routes: AppRoutePath[]) =>
	SetMetadata(REQUIRED_PAGE_ACCESS, { routes } satisfies PageAccessRequirement)

export const RequireSetupPage = (
	setupField: "step" | "module",
	source: "body" | "params" = "body"
) => SetMetadata(REQUIRED_PAGE_ACCESS, { setupField, source } satisfies PageAccessRequirement)

/** Invoice entry can create a customer, but cannot edit/archive the directory. */
export const RequireCustomerMutationPage = () =>
	SetMetadata(REQUIRED_PAGE_ACCESS, { customerMutation: true } satisfies PageAccessRequirement)
