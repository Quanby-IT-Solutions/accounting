import {
	normalizeBir2307FormData,
	type Bir2307FormData,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2307-model"

export type CertificateParty = { partyId: number | null; partyName: string; partyTin: string }
export function canonicalCertificateTin(value: string) {
	const digits = value.replace(/\D/g, "")
	return [9, 12, 14].includes(digits.length) && !/^0+$/.test(digits)
		? `${digits.slice(0, 9)}${digits.slice(9).padStart(5, "0")}`
		: null
}
export function certificateParty(value: unknown): CertificateParty | null {
	if (!value || typeof value !== "object") return null
	const row = value as Record<string, unknown>
	const partyId = typeof row.partyId === "number" ? row.partyId : null
	const partyTin = typeof row.partyTin === "string" ? row.partyTin : ""
	const partyName = typeof row.partyName === "string" ? row.partyName : ""
	return partyId !== null || canonicalCertificateTin(partyTin) !== null
		? { partyId, partyName, partyTin }
		: null
}
export function sameCertificateParty(first: CertificateParty, second: CertificateParty) {
	const sameId =
		first.partyId !== null && second.partyId !== null && first.partyId === second.partyId
	if (first.partyId !== null && second.partyId !== null && !sameId) return false
	const left = canonicalCertificateTin(first.partyTin),
		right = canonicalCertificateTin(second.partyTin)
	const knownTins = Boolean(left && right)
	if (knownTins && left !== right) return false
	return sameId || knownTins
}
export function refreshedCertificate(
	current: Bir2307FormData,
	refreshed: Bir2307FormData,
	direction: "sales" | "purchases",
	hasSources: boolean
) {
	const next = { ...current, ewtConfirmed: false }
	const own = direction === "sales" ? "payee" : "payor"
	const other = direction === "sales" ? "payor" : "payee"
	for (const field of ["Name", "Tin", "Address", "ZipCode"] as const)
		next[`${own}${field}`] = refreshed[`${own}${field}`]
	if (hasSources)
		for (const field of ["Name", "Tin", "Address"] as const)
			if (refreshed[`${other}${field}`].trim())
				next[`${other}${field}`] = refreshed[`${other}${field}`]
	return next
}
export function printableCertificateSignature(form: Bir2307FormData) {
	const {
		ewtConfirmed: _confirmed,
		evidenceReference: _evidence,
		...printed
	} = normalizeBir2307FormData(form)
	printed.payeeTin = canonicalCertificateTin(printed.payeeTin) ?? printed.payeeTin
	printed.payorTin = canonicalCertificateTin(printed.payorTin) ?? printed.payorTin
	return JSON.stringify(printed)
}
