import { ForbiddenException, Injectable } from "@nestjs/common"
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { apSupplierInvoices, salesInvoices } from "@repo/db/schema"

import { requireCompanyActor, requireHomeActor } from "@/common/security/actor-policy"

import { assertCompanyStorageKey } from "./upload-policy"

@Injectable()
export class StorageAccessService {
	private readonly db = createDBClient()

	async authorize(key: string, actorId: string, operation: "read" | "delete" = "read") {
		if (key.includes(`/users/${actorId}/signatures/`)) {
			const home = await requireHomeActor(actorId)
			if (!home.companyId) throw new ForbiddenException("File access denied")
			assertCompanyStorageKey(key, home.companyId, home.id)
			return { ...home, companyId: home.companyId }
		}
		const actor = await requireCompanyActor(actorId)
		if (key.startsWith("companies/")) {
			assertCompanyStorageKey(key, actor.companyId, actor.id)
			// Payment evidence is retained and read only through its scoped payment record.
			if (key.startsWith(`companies/${actor.companyId}/payment-proofs/`))
				throw new ForbiddenException("Access payment proofs through their payment records.")
			// Original supplier documents are retained even if their record save must
			// be retried. Denying deletion before linking also closes the upload/link race.
			if (
				operation === "delete" &&
				(key.startsWith(`companies/${actor.companyId}/supplier-invoices/`) ||
					key.startsWith(`companies/${actor.companyId}/supplier-documents/`))
			)
				throw new ForbiddenException(
					"Original supplier documents are retained and cannot be deleted."
				)
			return actor
		}
		// Generated invoice PDFs are immutable artifacts. A local download still
		// requires a persisted invoice link and the exact authenticated company.
		if (/^invoices\/[a-zA-Z0-9_-]{1,100}\/[1-9]\d*\/service-invoice\.pdf$/.test(key)) {
			if (operation !== "read" || key.split("/")[1] !== actor.companyId)
				throw new ForbiddenException("File access denied")
			const references = await this.db
				.select({ companyId: salesInvoices.companyId })
				.from(salesInvoices)
				.where(eq(salesInvoices.pdfStorageKey, key))
			if (!references.length || references.some(row => row.companyId !== actor.companyId))
				throw new ForbiddenException("File access denied")
			return actor
		}
		// Legacy keys can be read only through unambiguous persisted invoice links.
		// New attachments reject legacy keys, so a caller cannot manufacture a link
		// to another company's historical object. Legacy deletion is disabled.
		if (operation !== "read" || !/^supplier-invoices\/[a-zA-Z0-9._ -]{1,300}$/.test(key))
			throw new ForbiddenException("File ownership must be reviewed before access")
		const references = await this.db
			.select({ companyId: apSupplierInvoices.companyId })
			.from(apSupplierInvoices)
			.where(eq(apSupplierInvoices.attachmentKey, key))
		if (
			!references.length ||
			references.some(row => !row.companyId || row.companyId !== actor.companyId)
		)
			throw new ForbiddenException("File access denied")
		return actor
	}
}
