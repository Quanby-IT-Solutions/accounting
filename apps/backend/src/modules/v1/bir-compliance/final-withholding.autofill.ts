import { BadRequestException } from "@nestjs/common"

import { fqPeriod } from "@repo/contracts/bir-1601fq"
import { afPeriod } from "@repo/contracts/bir-1604f"

import type { V1Inputs } from "@/config/contract-types"

import { AnnualWithholdingService } from "./annual-withholding.service"
import { FinalWithholdingService } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

/** A preview reads sources but never records a completeness declaration or persists a form. */
export async function autoFillFinalWithholding(
	input: V1Inputs["birForms"]["prefill"],
	actorId: string,
	identity: Record<string, unknown>
) {
	if (input.branchId || input.reportRunId || input.originalFormId)
		throw new BadRequestException(
			"Automatic preview uses company-wide sources for a new return. Use source review for amendments."
		)
	if (!["0619-F", "1601-FQ", "1604-F"].includes(input.formType))
		throw new BadRequestException("Automatic withholding preview is not available for this form.")
	const formData: Record<string, unknown> = {
		...identity,
		autoFillPreview: true,
		completenessConfirmed: false,
		filingDetailsConfirmed: false,
	}
	let issues: string[] = []
	try {
		if (input.formType === "0619-F") {
			Object.assign(formData, {
				monthOf: input.periodStart.slice(0, 7),
				taxTypeCode: input.fwtCategory ?? "WF",
			})
			Object.assign(formData, await new FinalWithholdingService().generate(formData, actorId, true))
		} else if (input.formType === "1601-FQ") {
			const period = fqPeriod(
				input.periodStart.slice(0, 4),
				Math.floor((Number(input.periodStart.slice(5, 7)) - 1) / 3) + 1
			)
			if (input.periodStart !== period.start || input.periodEnd !== period.end)
				throw new BadRequestException("Select a complete calendar quarter.")
			Object.assign(formData, { year: period.year, quarter: period.quarter })
			Object.assign(
				formData,
				await new QuarterlyWithholdingService().generate(formData, actorId, true)
			)
		} else {
			const period = afPeriod(input.periodStart.slice(0, 4))
			if (input.periodStart !== period.start || input.periodEnd !== period.end)
				throw new BadRequestException("Select a complete calendar year.")
			Object.assign(formData, await new AnnualWithholdingService().preview(period.year, actorId))
			issues = (formData.autoFillIssues as string[]) ?? []
		}
	} catch (error) {
		// Authorization and infrastructure failures remain errors, never apparent zero-tax returns.
		if (!(error instanceof BadRequestException)) throw error
		issues.push(error.message)
	}
	formData.autoFillIssues = issues
	return {
		supported: issues.length === 0,
		reason: issues.join(" ") || null,
		reportRun: null,
		formData,
	}
}
