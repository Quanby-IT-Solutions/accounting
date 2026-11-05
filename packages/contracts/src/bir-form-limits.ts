/**
 * Printed character capacities for BIR Part I fields and the 2000-DST payment
 * grids. The database stores the full company address; these limits belong to
 * the form box, and an over-long value is rejected instead of being cut.
 */

export type BirFieldLimit = {
	path: string
	errorKey: string
	label: string
	limit: number
}

const HEADER_LIMITS: Record<string, readonly BirFieldLimit[]> = {
	"0605": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 120 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 150,
		},
	],
	"0619-E": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 68,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 40 },
	],
	"0619-F": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 68,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 40 },
	],
	"1601-C": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 34 },
	],
	"1601-EQ": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 34 },
	],
	"1601-FQ": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 34 },
	],
	"1604-C": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 29 },
	],
	"1604-E": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 29 },
	],
	"1604-F": [
		{
			path: "withholdingAgentName",
			errorKey: "withholdingAgentName",
			label: "Withholding agent name",
			limit: 40,
		},
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 29 },
	],
	"1700": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 72,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 32 },
	],
	"1701": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 70,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 32 },
	],
	"1701A": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 32 },
	],
	"1701Q": [
		{ path: "taxpayer.name", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "taxpayer.registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 72,
		},
		{
			path: "taxpayer.emailAddress",
			errorKey: "emailAddress",
			label: "Email address",
			limit: 32,
		},
	],
	"1702Q": [
		{ path: "registeredName", errorKey: "registeredName", label: "Registered name", limit: 76 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 68,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 27 },
	],
	"1702-EX": [
		{ path: "registeredName", errorKey: "registeredName", label: "Registered name", limit: 114 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 106,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 32 },
	],
	"1702-RT": [
		{ path: "registeredName", errorKey: "registeredName", label: "Registered name", limit: 114 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 106,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 32 },
	],
	"1702-MX": [
		{ path: "registeredName", errorKey: "registeredName", label: "Registered name", limit: 114 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 106,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 32 },
	],
	"2000-DST": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 28 },
	],
	"2550Q": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 71,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 27 },
	],
	"2551Q": [
		{ path: "taxpayerName", errorKey: "taxpayerName", label: "Taxpayer name", limit: 40 },
		{
			path: "registeredAddress",
			errorKey: "registeredAddress",
			label: "Registered address",
			limit: 70,
		},
		{ path: "emailAddress", errorKey: "emailAddress", label: "Email address", limit: 28 },
	],
}

export function formBoxTooLong(label: string, limit: number) {
	return `${label} is too long for this form box (${limit} characters maximum).`
}

export function formBoxLengthError(label: string, value: string, limit: number) {
	if (value.trim().length > limit) return formBoxTooLong(label, limit)
	return undefined
}

function readPath(data: Record<string, unknown>, path: string) {
	let current: unknown = data
	for (const part of path.split(".")) {
		if (!current || typeof current !== "object" || Array.isArray(current) || !(part in current))
			return undefined
		current = (current as Record<string, unknown>)[part]
	}
	return current
}

function canonicalFormCode(formCode: string) {
	return formCode.trim().toUpperCase()
}

export function headerFieldLengthErrors(formCode: string, data: object) {
	const errors: Record<string, string> = {}
	const record = data as Record<string, unknown>
	for (const field of HEADER_LIMITS[canonicalFormCode(formCode)] ?? []) {
		const value = readPath(record, field.path)
		if (typeof value !== "string") continue
		const issue = formBoxLengthError(field.label, value, field.limit)
		if (issue) errors[field.errorKey] = issue
	}
	if (canonicalFormCode(formCode) === "2000-DST" && Array.isArray(record.paymentRows)) {
		record.paymentRows.forEach((row, index) => {
			if (!row || typeof row !== "object") return
			const payment = row as Record<string, unknown>
			const checks: Array<[string, string, number]> = [
				["draweeBank", "Drawee bank", 5],
				["number", "Payment number", 6],
			]
			if (index === 3) checks.push(["particulars", "Payment particulars", 7])
			for (const [key, label, limit] of checks) {
				const value = payment[key]
				if (typeof value !== "string") continue
				const issue = formBoxLengthError(label, value, limit)
				if (issue) errors[`paymentRows.${index}.${key}`] = issue
			}
		})
	}
	return errors
}
