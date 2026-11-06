import { createHash } from "node:crypto"

import { vatReturnIssues, type VatPurchaseReview } from "@repo/contracts/bir-2550q"

import {
	cents,
	centsMoney,
	compute2550QSummary,
	type BirBookSnapshot,
} from "./bir-compliance.rules"

export function vatPurchaseSources(
	lines: Array<{ sourceBookRecordId: number | null; snapshot: Record<string, unknown> }>
): VatPurchaseReview[] {
	return lines
		.filter(line => line.snapshot.journalKind === "purchases_book")
		.map(line => {
			if (!line.sourceBookRecordId)
				throw new Error("Refresh the report to recover its purchase source references.")
			const source = line.snapshot
			const summary = compute2550QSummary([source as BirBookSnapshot])
			return {
				sourceId: line.sourceBookRecordId,
				fingerprint: createHash("sha256").update(JSON.stringify(source)).digest("hex"),
				reference: String(source.referenceNo ?? source.invoiceNo ?? line.sourceBookRecordId),
				taxableBase: summary.vatablePurchases,
				noInputBase: centsMoney(cents(summary.exemptPurchases) + cents(summary.zeroRatedPurchases)),
				recordedVat: summary.inputVat,
				category: "pending",
				inputUse: "pending",
				evidence: "",
			}
		})
}

export function assertVatReturnReady(data: Record<string, unknown>) {
	const issues = vatReturnIssues(data, true)
	if (Object.keys(issues).length) throw new Error(Object.values(issues)[0])
}
