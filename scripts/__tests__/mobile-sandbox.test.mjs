import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, it } from "node:test"

import { isPasswordValid } from "../../packages/contracts/dist/password-policy.js"
import {
	buildCredentialsFile,
	clearPasswordChange,
	generateSandboxPassword,
	HARNESS_CONTAINER,
	SANDBOX_ROLES,
	writePrivateJson,
} from "../../packages/e2e-web/scripts/sandbox-accounts.mjs"
import { sandboxOrigins } from "../../packages/e2e-web/scripts/sandbox.mjs"

const root = path.resolve(import.meta.dirname, "../..")
const docs = path.join(root, "apps/mobile/docs")
const read = file => fs.readFileSync(path.join(docs, file), "utf8")

describe("FND-2 sandbox accounts", () => {
	it("has exactly one synthetic account per required role", () => {
		assert.deepEqual(SANDBOX_ROLES.map(role => role.role).sort(), [
			"branch-staff",
			"business-admin",
			"firm-admin",
			"read-only",
		])
		for (const role of SANDBOX_ROLES)
			assert.match(
				role.email,
				/@([a-z0-9-]+\.)?demo\.quanby\.example$/,
				`${role.role} is synthetic`
			)
		assert.equal(new Set(SANDBOX_ROLES.map(role => role.email)).size, 4)
	})

	it("generates passwords the server accepts, different every time", () => {
		const passwords = Array.from({ length: 50 }, generateSandboxPassword)
		for (const password of passwords)
			assert.ok(isPasswordValid(password), "meets NewPasswordSchema")
		assert.equal(new Set(passwords).size, passwords.length)
	})

	it("builds the credentials file only when every role has a password", () => {
		const accounts = new Map(
			SANDBOX_ROLES.map(role => [role.role, { password: generateSandboxPassword() }])
		)
		const file = buildCredentialsFile({
			apiBaseUrls: { androidEmulator: "http://10.0.2.2:3000/api" },
			accounts,
		})
		assert.equal(file.purpose, "quanby-mobile-sandbox")
		assert.deepEqual(
			file.accounts.map(account => account.email),
			SANDBOX_ROLES.map(role => role.email)
		)
		accounts.delete("read-only")
		assert.throws(
			() => buildCredentialsFile({ apiBaseUrls: {}, accounts }),
			/No credentials for read-only/
		)
	})

	it("writes credentials readable only by the owner and refuses a symlink", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fnd2-"))
		try {
			const file = path.join(dir, "accounts.json")
			writePrivateJson(file, { a: 1 })
			assert.equal(fs.statSync(file).mode & 0o777, 0o600)
			writePrivateJson(file, { a: 2 })
			assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { a: 2 })
			const link = path.join(dir, "link.json")
			fs.symlinkSync(path.join(dir, "elsewhere.json"), link)
			assert.throws(() => writePrivateJson(link, {}), /regular file/)
		} finally {
			fs.rmSync(dir, { recursive: true, force: true })
		}
	})

	it("only writes inside a harness container, and only to sandbox accounts", () => {
		assert.ok(HARNESS_CONTAINER.test("qe-e2e-47d8cb9a"))
		assert.throws(
			() => clearPasswordChange("invoicing-db", ["read-only@sandbox.demo.quanby.example"]),
			/harness container/
		)
		assert.throws(
			() =>
				clearPasswordChange("qe-e2e-47d8cb9a; rm -rf /", ["read-only@sandbox.demo.quanby.example"]),
			/harness container/
		)
		assert.throws(
			() => clearPasswordChange("qe-e2e-47d8cb9a", ["admin@north.demo.quanby.example"]),
			/Not a sandbox account/
		)
		assert.throws(
			() => clearPasswordChange("qe-e2e-47d8cb9a", ["x'@sandbox.demo.quanby.example"]),
			/Not a sandbox account/
		)
	})

	it("allows the simulator, emulator and extra origins", () => {
		assert.deepEqual(sandboxOrigins(3000, " http://192.168.1.20:3000 ,http://localhost:3000"), [
			"http://localhost:3000",
			"http://127.0.0.1:3000",
			"http://10.0.2.2:3000",
			"http://192.168.1.20:3000",
		])
	})
})

describe("FND-2 hand-off documents", () => {
	it("contains the five documents", () => {
		for (const file of [
			"support-matrix.md",
			"gated-features.md",
			"offline-protocol.md",
			"navigation.md",
			"accounts.md",
		])
			assert.ok(fs.existsSync(path.join(docs, file)), file)
	})

	it("records the D13 support floor, and the Android build enforces it", () => {
		const matrix = read("support-matrix.md")
		assert.match(matrix, /Android 9 \(API 28\)/)
		assert.match(matrix, /iOS 15/)
		const gradle = fs.readFileSync(
			path.join(root, "apps/mobile/android/app/build.gradle.kts"),
			"utf8"
		)
		assert.match(gradle, /^\s*minSdk = 28$/m)
		const podfile = fs.readFileSync(path.join(root, "apps/mobile/ios/Podfile"), "utf8")
		assert.match(podfile, /platform :ios, '15\.0'/)
	})

	it("lists all six gated features from guide §8", () => {
		const gated = read("gated-features.md")
		for (const feature of [
			"BIR submission",
			"CWT-only",
			"offline number",
			"paper downtime",
			"commercial automation",
			"independent approver",
		])
			assert.ok(gated.includes(feature), feature)
	})

	it("documents both offline operations", () => {
		const protocol = read("offline-protocol.md")
		assert.match(protocol, /GET \/api\/v1\/offline\/context/)
		assert.match(protocol, /POST \/api\/v1\/offline\/sync/)
	})

	it("keeps the eight setup destinations from guide §1", () => {
		const navigation = read("navigation.md")
		for (const destination of [
			"Company Profile",
			"Invoice Setup",
			"Tax Settings",
			"Branch & Numbering",
			"Terminals",
			"Customers",
			"Products and Services",
			"User Management",
		])
			assert.ok(navigation.includes(destination), destination)
	})

	it("names every sandbox account and holds no credential", () => {
		const accounts = read("accounts.md")
		for (const role of SANDBOX_ROLES) assert.ok(accounts.includes(role.email), role.email)
		assert.doesNotMatch(accounts, /Qei!|Sbx9!|"password"\s*:/)
	})
})
