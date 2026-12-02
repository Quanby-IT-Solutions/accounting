/**
 * Release gate for the standalone product. Neither required approval has been supplied.
 * Environment settings and injected legacy adapter configuration cannot grant approval.
 * Change this policy only after reviewing the supplied schema and sandbox authorization.
 */
export const STANDALONE_EIS_POLICY = Object.freeze({
	schemaApproved: false,
	sandboxAuthorized: false,
})

export const STANDALONE_EIS_GATE_CONFIG = Object.freeze([
	"BIR_STANDALONE_SCHEMA_APPROVAL",
	"BIR_STANDALONE_SANDBOX_AUTHORIZATION",
])

export const STANDALONE_EIS_GATE_REASONS = Object.freeze([
	"The approved standalone electronic-invoice JSON schema has not been provided.",
	"Authorized BIR sandbox access has not been provided.",
])

export const STANDALONE_EIS_GATE_MESSAGE =
	"BIR transmission is gated until the approved standalone JSON schema and authorized sandbox access are provided."

export function isStandaloneEisAuthorized(): boolean {
	return STANDALONE_EIS_POLICY.schemaApproved && STANDALONE_EIS_POLICY.sandboxAuthorized
}
