import {
	ApplicantDetailsSchema,
	ApplicantDocumentKindSchema,
	type ApplicantApplication,
	type ApplicantDetails,
	type ApplicantRevision,
} from "@repo/contracts/applicant-onboarding"

type Snapshot = Pick<ApplicantApplication, "details" | "documents">

const storeDefaults: Partial<ApplicantDetails> = { physicalStore: true, onlineStore: false }

function detailText(details: ApplicantDetails, key: keyof ApplicantDetails) {
	const value = details[key] ?? storeDefaults[key]
	if (typeof value === "boolean") return value ? "Yes" : "No"
	return Array.isArray(value) ? value.join(", ") : (value ?? "")
}

/**
 * Compares a resubmission with the application as it was when corrections were
 * requested. Lists every requested item, then anything else the applicant changed.
 */
export function buildApplicantRevision(
	request: Pick<ApplicantApplication, "corrections" | "reviewNote">,
	before: Snapshot | undefined,
	after: Snapshot
): ApplicantRevision {
	const fileIds = (snapshot: Snapshot, kind: string) =>
		snapshot.documents
			.filter(document => document.kind === kind)
			.map(document => document.id)
			.sort()
			.join()
	const changes: ApplicantRevision["changes"] = []
	for (const item of [
		...ApplicantDetailsSchema.keyof().options,
		...ApplicantDocumentKindSchema.options,
	]) {
		const correction = request.corrections?.find(entry => entry.item === item)
		const isDetail = item in ApplicantDetailsSchema.shape
		const earlier =
			before && isDetail ? detailText(before.details, item as keyof ApplicantDetails) : undefined
		const changed =
			before &&
			(isDetail
				? earlier !== detailText(after.details, item as keyof ApplicantDetails)
				: fileIds(before, item) !== fileIds(after, item))
		if (!correction && !changed) continue
		changes.push({
			item,
			...(correction?.remark ? { remark: correction.remark } : {}),
			requested: Boolean(correction),
			...(changed === undefined ? {} : { changed }),
			...(changed && earlier !== undefined ? { before: earlier } : {}),
		})
	}
	return {
		note: request.reviewNote,
		changes: changes.sort((a, b) => Number(b.requested) - Number(a.requested)),
	}
}
