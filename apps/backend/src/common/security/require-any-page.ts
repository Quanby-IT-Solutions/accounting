import { SetMetadata } from "@nestjs/common"

import type { AppRoutePath } from "@repo/contracts"

export const REQUIRED_PAGE_ACCESS = "company:required-page-access"
export type PageAccessRequirement =
	| { routes: readonly AppRoutePath[] }
	| { setupField: "step" | "module"; source: "body" | "params" }
	| { customerMutation: true }
	| { ocrDocument: true }
	| { userAdministration: true }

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

/**
 * SET-9: creating and changing staff accounts needs User Management and
 * company administrator authority. A user editing only their own profile is
 * not user administration (`self-profile.ts`).
 */
export const RequireUserAdministration = () =>
	SetMetadata(REQUIRED_PAGE_ACCESS, { userAdministration: true } satisfies PageAccessRequirement)

/**
 * INV-12: an OCR scan of a sales invoice needs an invoice entry page; other
 * document types keep their earlier rules (`ocr-document-page.ts`).
 */
export const RequireOcrDocumentPage = () =>
	SetMetadata(REQUIRED_PAGE_ACCESS, { ocrDocument: true } satisfies PageAccessRequirement)
