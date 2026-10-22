import { BadRequestException } from "@nestjs/common"
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { companies } from "@repo/db/schema"

export function assertLiveCompanyProfile(profile: {
	status: string
	tin: string
	businessAddress: string
	zipCode: string
	rdoCode: string
	birCertificateOfRegistrationNo: string
	ptuAccreditationNo: string
	registeredEmail: string
	registeredPhone: string
	businessTaxRegime: string
}) {
	const required = [
		profile.tin,
		profile.businessAddress,
		profile.zipCode,
		profile.rdoCode,
		profile.birCertificateOfRegistrationNo,
		profile.registeredEmail,
		profile.registeredPhone,
	]
	const values = [...required, profile.ptuAccreditationNo]
	if (
		profile.status !== "active" ||
		profile.businessTaxRegime === "unconfigured" ||
		required.some(value => !value?.trim()) ||
		values.some(value =>
			/\b(sample|placeholder)\b|do[- ]not[- ]file|not[- ]valid|^tmp-/i.test(value)
		) ||
		/^0+$/.test(profile.zipCode)
	) {
		throw new BadRequestException(
			"Live invoicing and tax finalization require a completed company profile with real registration details. Historical review access does not verify registration."
		)
	}
}

export async function requireLiveCompanyProfile(companyId: string) {
	const [profile] = await createDBClient()
		.select()
		.from(companies)
		.where(eq(companies.id, companyId))
		.limit(1)
	if (!profile) throw new BadRequestException("Company profile is unavailable")
	assertLiveCompanyProfile(profile)
}
