import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { parseEnv } from "node:util"

import {
	buildHybridEnvironment,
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
			const args = ["--target", "laptop", "--root", root]
			const created = runHybridConfigurationCommand(args)
			expect(created.status).toBe("created")
			const filename = path.join(root, ".env.hybrid.laptop")
			const initial = readFileSync(filename, "utf8")
			expect(statSync(filename).mode & 0o777).toBe(0o600)
			expect(runHybridConfigurationCommand(args).status).toBe("preserved")
			expect(readFileSync(filename, "utf8")).toBe(initial)
			expect(() => runHybridConfigurationCommand([...args, "--output", "../.env.hybrid"])).toThrow(
				"HYBRID_CONFIG_OUTPUT_INVALID"
			)
			expect(() =>
				runHybridConfigurationCommand([...args, "--output", ".env.hybrid.example"])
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
