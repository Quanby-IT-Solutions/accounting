import { generateKeyPairSync } from "node:crypto"
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { loadEisCertificationConfig } from "./eis-config"

// Test-only module replacement exercises retained legacy mechanics, not standalone approval.
jest.mock("./eis-standalone-policy", () => ({ isStandaloneEisAuthorized: () => true }))

describe("legacy CAS configuration mechanics (not standalone approval)", () => {
	const keys = generateKeyPairSync("rsa", { modulusLength: 2048 })
	const directory = mkdtempSync(join(tmpdir(), "eis-config-owned-"))
	const publicFile = join(directory, "synthetic-bir-public.pem")
	const privateFile = join(directory, "synthetic-taxpayer-private.pem")
	const publicDerFile = join(directory, "synthetic-bir-public.der.base64")
	const privateDerFile = join(directory, "synthetic-taxpayer-private.der.base64")
	beforeAll(() => {
		writeFileSync(publicFile, keys.publicKey.export({ type: "spki", format: "pem" }))
		writeFileSync(privateFile, keys.privateKey.export({ type: "pkcs8", format: "pem" }))
		writeFileSync(
			publicDerFile,
			keys.publicKey.export({ type: "spki", format: "der" }).toString("base64")
		)
		writeFileSync(
			privateDerFile,
			keys.privateKey.export({ type: "pkcs8", format: "der" }).toString("base64")
		)
	})
	afterAll(() => {
		// Remove only the four exact files created here, then the now-empty directory.
		for (const file of [publicFile, privateFile, publicDerFile, privateDerFile]) unlinkSync(file)
		rmdirSync(directory)
	})
	const valid = (): NodeJS.ProcessEnv => ({
		BIR_EIS_ENABLED: "true",
		BIR_EIS_ENVIRONMENT: "certification",
		BIR_EIS_ENDPOINTS_CONFIRMED: "true",
		BIR_EIS_CERTIFICATION_DATA_CONFIRMED: "true",
		BIR_EIS_SCHEMA_PROFILE: "cas-v2.1",
		BIR_EIS_COMPANY_ID: "synthetic-company",
		BIR_EIS_ACCREDITATION_ID: "20146IT4",
		BIR_EIS_APPLICATION_ID: "APPTEST1",
		BIR_EIS_APPLICATION_KEY: "synthetic-app-key",
		BIR_EIS_USER_ID: "synthetic-user",
		BIR_EIS_PASSWORD: " synthetic-password ",
		BIR_EIS_KEY_ID: "KeyPair1",
		BIR_EIS_PUBLIC_KEY_FILE: publicFile,
		BIR_EIS_SIGNING_PRIVATE_KEY_FILE: privateFile,
	})
	it("is disabled and unready by default without throwing on missing configuration", () => {
		const result = loadEisCertificationConfig({})
		expect(result).toMatchObject({
			enabled: false,
			ready: false,
			companyId: null,
			settings: null,
			environment: "certification",
		})
		expect(result.missingConfig).toContain("BIR_EIS_ENABLED")
	})
	it("requires explicit certification data/endpoint confirmation, not only credentials", () => {
		const env = valid()
		delete env.BIR_EIS_CERTIFICATION_DATA_CONFIRMED
		delete env.BIR_EIS_ENDPOINTS_CONFIRMED
		expect(loadEisCertificationConfig(env)).toMatchObject({ ready: false, settings: null })
	})
	it("loads company-bound RSA keys and preserves password whitespace", () => {
		const config = loadEisCertificationConfig(valid())
		expect(config.ready).toBe(true)
		expect(config.missingConfig).toEqual([])
		expect(config.settings?.password).toBe(" synthetic-password ")
		expect(config.settings?.authPath).toBe("/api/authentication")
		expect(config.settings?.submitPath).toBe("/v2/invoices")
	})
	it("accepts the guide's base64 DER key files as well as PEM", () => {
		const config = loadEisCertificationConfig({
			...valid(),
			BIR_EIS_PUBLIC_KEY_FILE: publicDerFile,
			BIR_EIS_SIGNING_PRIVATE_KEY_FILE: privateDerFile,
		})
		expect(config.ready).toBe(true)
	})
	it.each([
		["BIR_EIS_ENVIRONMENT", "production"],
		["BIR_EIS_BASE_URL", "https://eis-api.bir.gov.ph"],
		["BIR_EIS_AUTH_PATH", "https://attacker.example/authentication"],
		["BIR_EIS_SUBMIT_PATH", "//attacker.example/invoices"],
		["BIR_EIS_INQUIRY_PATH", "/invoice_result/{submitId}?redirect=evil"],
		["BIR_EIS_TIMEOUT_MS", "99999999"],
		["BIR_EIS_APPLICATION_ID", "header\r\ninjection"],
	])("rejects unsafe setting %s", (name, value) => {
		const config = loadEisCertificationConfig({ ...valid(), [name]: value })
		expect(config.ready).toBe(false)
		expect(config.settings).toBeNull()
		expect(config.missingConfig).toContain(name)
	})
	it("reports only a setting name when a key file is unreadable", () => {
		const secretPath = join(directory, "private-file-that-does-not-exist.pem")
		const config = loadEisCertificationConfig({
			...valid(),
			BIR_EIS_SIGNING_PRIVATE_KEY_FILE: secretPath,
		})
		expect(config.missingConfig).toContain("BIR_EIS_SIGNING_PRIVATE_KEY_FILE")
		expect(JSON.stringify({ ...config, settings: null })).not.toContain(secretPath)
	})
})
