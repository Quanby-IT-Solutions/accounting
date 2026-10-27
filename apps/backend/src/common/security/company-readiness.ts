import { BadRequestException } from "@nestjs/common"
import { eq } from "drizzle-orm"

import {
	getCompanyReadinessIssues,
	type CompanyReadinessProfile,
} from "@repo/contracts/company-readiness"
import { createDBClient } from "@repo/db/client"
import { companies } from "@repo/db/schema"

export function assertLiveCompanyProfile(profile: CompanyReadinessProfile) {
	const issues = getCompanyReadinessIssues(profile)
	if (issues.length) {
		throw new BadRequestException(
			`Complete Company Profile before posting invoices or finalizing tax records: ${issues.map(issue => issue.message).join(" ")}`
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
