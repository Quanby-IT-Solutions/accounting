import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto"
import { readFileSync } from "node:fs"

import { BIR_CAS_CERTIFICATION_ID_PATTERN } from "../document-archive/bir-cas-sales-data.schema"
import {
	isReportingCompanyId,
	loadEisReportingScope,
	loadEspOwnBillingCompanyId,
	type EisReportingScope,
} from "./eis-reporting-scope"
import { isStandaloneEisAuthorized, STANDALONE_EIS_GATE_CONFIG } from "./eis-standalone-policy"

export const EIS_CERTIFICATION_ORIGIN = "https://eis-cert.bir.gov.ph"
export const EIS_SCHEMA_PROFILE = "cas-v2.2"

export interface EisCertificationSettings {
	schemaProfile: typeof EIS_SCHEMA_PROFILE | "cas-v2.1"
	companyId: string
	reportingScope: EisReportingScope
	accreditationId: string
	applicationId: string
	applicationKey: string
	userId: string
	password: string
	keyId: string
	eisPublicKey: KeyObject
	signingPrivateKey: KeyObject
	authPath: string
	submitPath: string
	inquiryPath: string
	timeoutMs: number
}

export interface EisCertificationConfiguration {
	environment: "certification"
	enabled: boolean
	ready: boolean
	missingConfig: string[]
	companyId: string | null
	settings: EisCertificationSettings | null
}

function keyMaterial(path: string): string | Buffer {
	const source = readFileSync(path, "utf8")
	if (source.length > 32_768) throw new Error("EIS_KEY_INVALID")
	if (source.includes("-----BEGIN ")) return source
	const base64 = source.replace(/\s/g, "")
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error("EIS_KEY_INVALID")
	return Buffer.from(base64, "base64")
}

/** Configuration errors are exposed as setting NAMES only; never secret values or file paths. */
export function loadEisCertificationConfig(
	env: NodeJS.ProcessEnv = process.env
): EisCertificationConfiguration {
	// Do not load credential/key material for an integration awaiting external approval.
	if (!isStandaloneEisAuthorized())
		return {
			environment: "certification",
			enabled: env.BIR_EIS_ENABLED === "true",
			ready: false,
			missingConfig: [...STANDALONE_EIS_GATE_CONFIG],
			companyId: env.BIR_EIS_COMPANY_ID?.trim() || null,
			settings: null,
		}
	const missingConfig: string[] = []
	const required = (name: string, valid: (value: string) => boolean = value => Boolean(value)) => {
		const value = env[name]?.trim() ?? ""
		if (!valid(value)) missingConfig.push(name)
		return value
	}
	const enabled = env.BIR_EIS_ENABLED === "true"
	if (!enabled) missingConfig.push("BIR_EIS_ENABLED")
	if (env.BIR_EIS_ENVIRONMENT && env.BIR_EIS_ENVIRONMENT !== "certification")
		missingConfig.push("BIR_EIS_ENVIRONMENT")
	if (env.BIR_EIS_BASE_URL && env.BIR_EIS_BASE_URL !== EIS_CERTIFICATION_ORIGIN)
		missingConfig.push("BIR_EIS_BASE_URL")
	if (env.BIR_EIS_ENDPOINTS_CONFIRMED !== "true") missingConfig.push("BIR_EIS_ENDPOINTS_CONFIRMED")
	if (env.BIR_EIS_CERTIFICATION_DATA_CONFIRMED !== "true")
		missingConfig.push("BIR_EIS_CERTIFICATION_DATA_CONFIRMED")
	if (env.BIR_EIS_SCHEMA_PROFILE !== EIS_SCHEMA_PROFILE)
		missingConfig.push("BIR_EIS_SCHEMA_PROFILE")
	const companyId = required("BIR_EIS_COMPANY_ID", isReportingCompanyId)
	if (!loadEspOwnBillingCompanyId(env)) missingConfig.push("ESP_OWN_BILLING_COMPANY_ID")
	const reportingScope = loadEisReportingScope(env)
	const accreditationId = required("BIR_EIS_ACCREDITATION_ID", value =>
		BIR_CAS_CERTIFICATION_ID_PATTERN.test(value)
	)
	const applicationId = required("BIR_EIS_APPLICATION_ID", value =>
		/^[A-Za-z0-9_-]{1,128}$/.test(value)
	)
	const applicationKey = required("BIR_EIS_APPLICATION_KEY")
	const userId = required("BIR_EIS_USER_ID")
	// Password whitespace is significant; do not trim the configured credential.
	const password = env.BIR_EIS_PASSWORD ?? ""
	if (!password) missingConfig.push("BIR_EIS_PASSWORD")
	const keyId = required("BIR_EIS_KEY_ID", value => /^[A-Za-z0-9_.-]{1,128}$/.test(value))
	const publicKeyFile = required("BIR_EIS_PUBLIC_KEY_FILE")
	const signingKeyFile = required("BIR_EIS_SIGNING_PRIVATE_KEY_FILE")
	const authPath = env.BIR_EIS_AUTH_PATH ?? "/api/authentication"
	const submitPath = env.BIR_EIS_SUBMIT_PATH ?? "/v2/invoices"
	const inquiryPath = env.BIR_EIS_INQUIRY_PATH ?? "/invoice_result/{submitId}"
	if (!["/api/authentication", "/api/v2/authentication"].includes(authPath))
		missingConfig.push("BIR_EIS_AUTH_PATH")
	if (!["/api/invoices", "/v2/invoices", "/api/v2/invoices"].includes(submitPath))
		missingConfig.push("BIR_EIS_SUBMIT_PATH")
	if (
		![
			"/api/invoice_result/{submitId}",
			"/api/v2/invoice_result/{submitId}",
			"/v2/invoice_result/{submitId}",
			"/invoice_result/{submitId}",
		].includes(inquiryPath)
	)
		missingConfig.push("BIR_EIS_INQUIRY_PATH")
	const timeoutMs = env.BIR_EIS_TIMEOUT_MS ? Number(env.BIR_EIS_TIMEOUT_MS) : 20_000
	if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 45_000)
		missingConfig.push("BIR_EIS_TIMEOUT_MS")
	let eisPublicKey: KeyObject | undefined
	let signingPrivateKey: KeyObject | undefined
	if (publicKeyFile) {
		try {
			const key = keyMaterial(publicKeyFile)
			eisPublicKey = createPublicKey(
				typeof key === "string" ? key : { key, format: "der", type: "spki" }
			)
			if (
				eisPublicKey.asymmetricKeyType !== "rsa" ||
				(eisPublicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
			)
				throw new Error("EIS_KEY_INVALID")
		} catch {
			missingConfig.push("BIR_EIS_PUBLIC_KEY_FILE")
		}
	}
	if (signingKeyFile) {
		try {
			const key = keyMaterial(signingKeyFile)
			signingPrivateKey = createPrivateKey({
				key,
				...(typeof key === "string" ? {} : { format: "der", type: "pkcs8" }),
				...(env.BIR_EIS_SIGNING_KEY_PASSPHRASE
					? { passphrase: env.BIR_EIS_SIGNING_KEY_PASSPHRASE }
					: {}),
			})
			if (
				signingPrivateKey.asymmetricKeyType !== "rsa" ||
				(signingPrivateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
			)
				throw new Error("EIS_KEY_INVALID")
		} catch {
			missingConfig.push("BIR_EIS_SIGNING_PRIVATE_KEY_FILE")
		}
	}
	const ready =
		missingConfig.length === 0 && Boolean(eisPublicKey && signingPrivateKey && reportingScope)
	return {
		environment: "certification",
		enabled,
		ready,
		missingConfig: [...new Set(missingConfig)],
		companyId: companyId || null,
		settings: ready
			? {
					schemaProfile: EIS_SCHEMA_PROFILE,
					companyId,
					reportingScope: reportingScope!,
					accreditationId,
					applicationId,
					applicationKey,
					userId,
					password,
					keyId,
					eisPublicKey: eisPublicKey!,
					signingPrivateKey: signingPrivateKey!,
					authPath,
					submitPath,
					inquiryPath,
					timeoutMs,
				}
			: null,
	}
}
