const resultMessages: Readonly<Record<string, string>> = {
	SUC001: "BIR accepted this document.",
	SYN002: "BIR could not verify the document signature.",
	SYN003: "BIR already has a document with this EIS Unique ID.",
	SYN004: "The document failed BIR schema validation.",
	ERR001: "BIR did not recognize the seller’s TIN.",
	ERR002: "BIR found an invalid or mismatched issuance date or time.",
	ERR003: "BIR found an invalid transmission date or time.",
	ERR004: "The sales and VAT amounts failed BIR validation.",
	ERR005: "A classification code failed BIR validation.",
	ERR006: "The EIS Unique ID has a different certification number from the transmission system.",
	ERR007: "The document being corrected could not be verified.",
	ERR011: "The document type failed BIR validation.",
	ERR012: "The seller type failed BIR validation.",
	ERR013: "The seller is ineligible for the reported RBE local sale.",
	ERR014: "The transaction classification failed BIR validation.",
	ERR015: "The seller’s TIN and branch code do not identify a registered business enterprise.",
	ERR999: "BIR returned an unspecified document validation error.",
	EIS_PARTIALLY_ACCEPTED: "BIR accepted some documents and rejected others in this submission.",
	EIS_RESULT_REVIEW_REQUIRED: "The final BIR validation result needs review.",
	EIS_REMOTE_E21: "BIR could not decrypt the submitted data.",
	EIS_REMOTE_E22: "BIR could not read the submitted JSON data.",
}

/** Retain the result code and supply fixed text without exposing upstream descriptions. */
export function eisValidationMessage(code: string | null | undefined): string | null {
	if (!code) return null
	const result = code.replace(/^EIS_REJECTED_/, "")
	if (Object.hasOwn(resultMessages, result)) return resultMessages[result]!
	return /^(?:SYN|ERR)\d{3}$/.test(result) ? "The document failed BIR validation." : null
}
