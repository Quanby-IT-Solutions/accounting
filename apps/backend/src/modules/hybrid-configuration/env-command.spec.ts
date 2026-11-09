import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { parseEnv } from "node:util"

import {
	buildHybridEnvironment,
	mergeRootEnvironment,
	parseConfigurationArguments,
	privateDatabaseUrl,
	runHybridConfigurationCommand,
} from "./env-command"

const backend = {
	DATABASE_URL: "postgresql://app:p%40ss%24%27word@db.example.test:5432/accounting_pos",
	REALTIME_DATABASE_URL:
		"postgresql://app:p%40ss%24%27word@direct.example.test:5432/accounting_pos",
	DB_SSL_MODE: "verify-full",
	EMAIL_USER: "sender@example.test",
	EMAIL_PASS: "private-mail-password",
	AWS_SECRET_ACCESS_KEY: "private-s3-secret",
	BETTER_AUTH_SECRET: "private-auth-secret",
}

describe("private hybrid configuration", () => {
	it("preserves password bytes while making URLs safe for literal Compose values", () => {
		const url = new URL(privateDatabaseUrl(backend.DATABASE_URL))
		expect(decodeURIComponent(url.password)).toBe("p@ss$'word")
		expect(url.pathname).toBe("/accounting_pos")
		expect(privateDatabaseUrl("postgres://app:literal$pass@db.test/main")).toContain(
			"literal%24pass"
		)
	})

	it("generates AWS settings without copying unrelated private credentials", () => {
		const contents = buildHybridEnvironment("aws", backend, { PADDLEOCR_TOKEN: "o".repeat(64) })
		const env = parseEnv(contents)
		expect(env.APP_URL).toBe("https://qaccounting.quanbyit.com")
		expect(env.BACKGROUND_JOBS_ENABLED).toBe("true")
		expect(env.STORAGE_MIRROR_NODE_ID).toBe("aws-production")
		expect(env.HYBRID_REALTIME_DATABASE_URL).toContain("direct.example.test")
		expect(env.PADDLEOCR_TOKEN).toBe("o".repeat(64))
		expect(env.LOCAL_STORAGE_TOKEN).toMatch(/^[a-f0-9]{64}$/)
		expect(env.LOCAL_STORAGE_TOKEN).not.toBe(env.LOCAL_MIRROR_ADMIN_PASSWORD)
		for (const secret of [
			backend.EMAIL_PASS,
			backend.AWS_SECRET_ACCESS_KEY,
			backend.BETTER_AUTH_SECRET,
		]) {
			expect(contents).not.toContain(secret)
		}
	})

	it("generates distinct laptop identities and disables duplicate business jobs", () => {
		const first = parseEnv(buildHybridEnvironment("laptop", backend, {}))
		const second = parseEnv(buildHybridEnvironment("laptop", backend, {}))
		expect(first.APP_URL).toBe("http://localhost:3001")
		expect(first.DEPLOYMENT_MODE).toBe("onpremise")
		expect(first.BACKGROUND_JOBS_ENABLED).toBe("false")
		expect(first.STORAGE_MIRROR_NODE_ID).toMatch(/^laptop-[a-f0-9]{12}$/)
		expect(first.STORAGE_MIRROR_NODE_ID).not.toBe(second.STORAGE_MIRROR_NODE_ID)
		expect(first.HYBRID_SMTP_HOST).toBe("smtp.gmail.com")
		expect(first.HYBRID_SMTP_PORT).toBe("465")
	})

	it("preserves the explicit relay and reviewed legacy TLS exception", () => {
		const env = parseEnv(
			buildHybridEnvironment(
				"laptop",
				{
					...backend,
					DB_SSL_MODE: "require",
					DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "true",
					SMTP_HOST: "mail.lan.test",
					SMTP_PORT: "2525",
					SMTP_SECURE: "false",
				},
				{}
			)
		)
		expect(env.HYBRID_DB_SSL_MODE).toBe("no-verify")
		expect(env.HYBRID_SMTP_HOST).toBe("mail.lan.test")
		expect(env.HYBRID_SMTP_PORT).toBe("2525")
	})

	it.each([
		[undefined, "25"],
		["true", "465"],
	])("preserves an explicit SMTP relay's default port for secure=%s", (secure, port) => {
		const env = parseEnv(
			buildHybridEnvironment(
				"laptop",
				{ ...backend, SMTP_HOST: "mail.lan.test", SMTP_SECURE: secure },
				{}
			)
		)
		expect(env.HYBRID_SMTP_PORT).toBe(port)
	})

	it("rejects missing database, invalid URLs, plaintext remote TLS and unsafe values without including secrets", () => {
		expect(() => buildHybridEnvironment("aws", {}, {})).toThrow(
			"HYBRID_CONFIG_DATABASE_URL_REQUIRED"
		)
		expect(() => privateDatabaseUrl("https://private-secret/db")).toThrow(
			"HYBRID_CONFIG_DATABASE_URL_INVALID"
		)
		expect(() => buildHybridEnvironment("aws", { ...backend, DB_SSL_MODE: "disable" }, {})).toThrow(
			"HYBRID_CONFIG_REMOTE_TLS_REQUIRED"
		)
		expect(() =>
			buildHybridEnvironment("aws", backend, { PADDLEOCR_TOKEN: "o".repeat(64) + "\nSECRET" })
		).toThrow("HYBRID_CONFIG_UNSAFE_VALUE")
	})

	it("creates owner-only env files and preserves existing identities and tokens", () => {
		const root = mkdtempSync(path.join(tmpdir(), "qcas-env-test-"))
		try {
			mkdirSync(path.join(root, "apps/backend"), { recursive: true })
			writeFileSync(
				path.join(root, "apps/backend/.env"),
				Object.entries(backend)
					.map(([key, value]) => `${key}="${value}"`)
					.join("\n")
			)
			const args = ["--target", "laptop", "--root", root, "--output", ".env.hybrid.laptop"]
			const created = runHybridConfigurationCommand(args)
			expect(created.status).toBe("created")
			const filename = path.join(root, ".env.hybrid.laptop")
			const initial = readFileSync(filename, "utf8")
			// Windows reports DOS file attributes through mode; POSIX owner bits do not describe its ACL.
			if (process.platform !== "win32") expect(statSync(filename).mode & 0o777).toBe(0o600)
			expect(runHybridConfigurationCommand(args).status).toBe("preserved")
			expect(readFileSync(filename, "utf8")).toBe(initial)
			expect(() =>
				runHybridConfigurationCommand([...args.slice(0, 4), "--output", "../.env.hybrid"])
			).toThrow("HYBRID_CONFIG_OUTPUT_INVALID")
			expect(() =>
				runHybridConfigurationCommand([...args.slice(0, 4), "--output", ".env.hybrid.example"])
			).toThrow("HYBRID_CONFIG_OUTPUT_INVALID")
		} finally {
			rmSync(root, { recursive: true, force: true })
		}
	})

	it("requires a known target and rejects repeated arguments", () => {
		expect(() => parseConfigurationArguments([])).toThrow("HYBRID_CONFIG_TARGET_REQUIRED")
		expect(() => parseConfigurationArguments(["--target", "other"])).toThrow(
			"HYBRID_CONFIG_TARGET_REQUIRED"
		)
		expect(() => parseConfigurationArguments(["--target", "aws", "--target", "laptop"])).toThrow(
			"HYBRID_CONFIG_INVALID_ARGUMENTS"
		)
	})
})

describe("root env deployment settings", () => {
	function fixture(run: (root: string) => void) {
		const root = mkdtempSync(path.join(tmpdir(), "qcas-root-env-test-"))
		try {
			mkdirSync(path.join(root, "apps/backend"), { recursive: true })
			writeFileSync(
				path.join(root, "apps/backend/.env"),
				Object.entries(backend)
					.map(([key, value]) => `${key}="${value}"`)
					.join("\n")
			)
			run(root)
		} finally {
			rmSync(root, { recursive: true, force: true })
		}
	}

	it("preserves unrelated records and multiline values containing managed-looking assignments", () => {
		const original =
			'# Keep this comment\nUNRELATED_TOKEN="private$token"\nCERTIFICATE="line1\nAPP_URL=inside-certificate\nline3"\nAPP_URL=https://old.test\nexport APP_URL="https://duplicate.test"\n'
		const merged = mergeRootEnvironment(original, { APP_URL: "http://localhost:3001" })
		expect(parseEnv(merged)).toEqual({
			UNRELATED_TOKEN: "private$token",
			CERTIFICATE: "line1\nAPP_URL=inside-certificate\nline3",
			APP_URL: "http://localhost:3001",
		})
		expect(merged).toContain("# Keep this comment")
		expect(merged).not.toContain("https://old.test")
		expect(merged).not.toContain("https://duplicate.test")
		expect(mergeRootEnvironment(merged, { APP_URL: "http://localhost:3001" })).toBe(merged)
	})

	it("updates root .env by default without rotating existing private settings or duplicating keys", () =>
		fixture(root => {
			const filename = path.join(root, ".env")
			writeFileSync(
				filename,
				'# existing root configuration\nUNRELATED_SECRET="keep-me$private"\nPADDLEOCR_TOKEN=' +
					"o".repeat(64) +
					"\nNEXT_PUBLIC_API_BASE_URL=https://old.example.test/api\n"
			)
			const args = ["--target", "laptop", "--root", root]
			expect(runHybridConfigurationCommand(args).status).toBe("updated")
			const initial = readFileSync(filename, "utf8")
			const env = parseEnv(initial)
			expect(env.UNRELATED_SECRET).toBe("keep-me$private")
			expect(env.PADDLEOCR_TOKEN).toBe("o".repeat(64))
			expect(env.APP_URL).toBe("http://localhost:3001")
			expect(env.NEXT_PUBLIC_API_BASE_URL).toBe("http://localhost:3001/api")
			expect(env.BACKGROUND_JOBS_ENABLED).toBe("false")
			if (process.platform !== "win32") expect(statSync(filename).mode & 0o777).toBe(0o600)
			expect(runHybridConfigurationCommand(args).status).toBe("updated")
			expect(readFileSync(filename, "utf8")).toBe(initial)
			expect(initial.match(/^PADDLEOCR_TOKEN=/gm)).toHaveLength(1)
		}))

	it("imports a previously prepared laptop profile into root and keeps its stable node and storage token", () =>
		fixture(root => {
			const profile = buildHybridEnvironment("laptop", backend, {})
			writeFileSync(path.join(root, ".env.hybrid.laptop"), profile)
			writeFileSync(path.join(root, ".env"), "UNRELATED_SETTING=retained\n")
			runHybridConfigurationCommand(["--target", "laptop", "--root", root])
			const actual = parseEnv(readFileSync(path.join(root, ".env"), "utf8"))
			const previous = parseEnv(profile)
			for (const key of [
				"STORAGE_MIRROR_NODE_ID",
				"LOCAL_STORAGE_TOKEN",
				"LOCAL_MIRROR_ADMIN_PASSWORD",
				"LOCAL_MIRROR_APP_PASSWORD",
			])
				expect(actual[key]).toBe(previous[key])
			expect(actual.UNRELATED_SETTING).toBe("retained")
			expect(readFileSync(path.join(root, ".env.hybrid.laptop"), "utf8")).toBe(profile)
		}))

	it("keeps the current AWS gateway and OCR settings while importing stable legacy credentials", () =>
		fixture(root => {
			const profile = buildHybridEnvironment("aws", backend, {}).replace(
				"GATEWAY_PORT='3001'",
				"GATEWAY_PORT='3999'"
			)
			writeFileSync(path.join(root, ".env.hybrid"), profile)
			const filename = path.join(root, ".env")
			const ocrToken = "a".repeat(64)
			writeFileSync(
				filename,
				[
					"APP_URL=https://qaccounting.quanbyit.com",
					"GATEWAY_BIND=0.0.0.0",
					"GATEWAY_PORT=3001",
					`PADDLEOCR_TOKEN=${ocrToken}`,
				].join("\n")
			)
			const args = ["--target", "aws", "--root", root]
			expect(runHybridConfigurationCommand(args).status).toBe("updated")
			const merged = readFileSync(filename, "utf8")
			const actual = parseEnv(merged)
			const previous = parseEnv(profile)
			expect(actual.GATEWAY_BIND).toBe("0.0.0.0")
			expect(actual.GATEWAY_PORT).toBe("3001")
			expect(actual.PADDLEOCR_TOKEN).toBe(ocrToken)
			for (const key of [
				"STORAGE_MIRROR_NODE_ID",
				"HYBRID_DATABASE_URL",
				"HYBRID_REALTIME_DATABASE_URL",
				"LOCAL_STORAGE_TOKEN",
				"LOCAL_MIRROR_ADMIN_PASSWORD",
				"LOCAL_MIRROR_APP_PASSWORD",
			])
				expect(actual[key]).toBe(previous[key])
			expect(runHybridConfigurationCommand(args).status).toBe("updated")
			expect(readFileSync(filename, "utf8")).toBe(merged)
		}))

	it("does not reuse a root profile's disk identity for the other target", () =>
		fixture(root => {
			runHybridConfigurationCommand(["--target", "laptop", "--root", root])
			const filename = path.join(root, ".env")
			const initial = readFileSync(filename, "utf8")
			expect(() => runHybridConfigurationCommand(["--target", "aws", "--root", root])).toThrow(
				"HYBRID_CONFIG_ROOT_TARGET_MISMATCH"
			)
			expect(readFileSync(filename, "utf8")).toBe(initial)
		}))

	it("refuses invalid saved tokens or plaintext remote TLS without modifying root", () =>
		fixture(root => {
			const filename = path.join(root, ".env")
			for (const setting of ["LOCAL_STORAGE_TOKEN=short\n", "HYBRID_DB_SSL_MODE=disable\n"]) {
				writeFileSync(filename, setting)
				expect(() => runHybridConfigurationCommand(["--target", "aws", "--root", root])).toThrow(
					/HYBRID_CONFIG_(?:TOKEN_INVALID|REMOTE_TLS_REQUIRED)/
				)
				expect(readFileSync(filename, "utf8")).toBe(setting)
			}
		}))
})
