import { ForbiddenException, Injectable } from "@nestjs/common"
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { apSupplierInvoices } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { assertCompanyStorageKey } from "./upload-policy"

@Injectable()
export class StorageAccessService {
	private readonly db = createDBClient()

	async authorize(key: string, actorId: string, operation: "read" | "delete" = "read") {
		const actor = await requireCompanyActor(actorId)
		if (key.startsWith("companies/")) {
			assertCompanyStorageKey(key, actor.companyId, actor.id)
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
