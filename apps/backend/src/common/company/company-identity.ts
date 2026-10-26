/** Internal draft identifiers are never taxpayer identity shown to clients. */
export function publicCompanyTin(value: string | null | undefined) {
	const tin = value?.trim() ?? ""
	return /^(?:PENDING:|TMP-)/i.test(tin) ? "" : tin
}
