import { ServiceUnavailableException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { PRODUCT_NAME, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"
import type { DBClient } from "@repo/db/client"

type ProviderRow = {
	softwareName: string
	softwareVersion: string
	posSupplierName: string
	posSupplierTin: string
	posSupplierAddress: string
	posSupplierAccreditationNo: string
	posSupplierAccreditationIssuedAt: string
	posSupplierAccreditationValidUntil: string
	complianceNotes: string
}

const LEGACY_SOFTWARE_NAMES = new Set([
	"quanby computerized accounting system",
	"quanby accounting",
	"quanby electronic invoicing",
	"quanby e-invoicing",
	"qacctng",
	"qacctg",
	"qaccounting",
	"qacctng pos + accounting",
	"qacctg pos + accounting",
	"qaccounting pos + accounting",
	"quanby pos + accounting",
])

export function normalizeProviderSoftwareName(softwareName: string) {
	return LEGACY_SOFTWARE_NAMES.has(softwareName.trim().toLowerCase()) ? PRODUCT_NAME : softwareName
}

/** Current app metadata is code-owned; legal provider and accreditation records remain database-owned. */
export async function loadSystemProviderProfile(db: Pick<DBClient, "execute">) {
	const result = await db.execute(sql`
		SELECT software_name AS "softwareName", software_version AS "softwareVersion",
			pos_supplier_name AS "posSupplierName", pos_supplier_tin AS "posSupplierTin",
			pos_supplier_address AS "posSupplierAddress",
			pos_supplier_accreditation_no AS "posSupplierAccreditationNo",
			pos_supplier_accreditation_issued_at::text AS "posSupplierAccreditationIssuedAt",
			pos_supplier_accreditation_valid_until::text AS "posSupplierAccreditationValidUntil",
			compliance_notes AS "complianceNotes"
		FROM system_provider_profile WHERE id = 'quanby' LIMIT 1
	`)
	const row = (Array.isArray(result) ? result : result.rows)?.[0] as ProviderRow | undefined
	if (!row) throw new ServiceUnavailableException("System provider profile is unavailable.")
	return {
		...row,
		softwareName: PRODUCT_NAME,
		softwareVersion: PRODUCT_VERSION_LABEL,
		posSupplierAccreditationIssuedAt: new Date(`${row.posSupplierAccreditationIssuedAt}T00:00:00Z`),
		posSupplierAccreditationValidUntil: new Date(
			`${row.posSupplierAccreditationValidUntil}T00:00:00Z`
		),
	}
}
