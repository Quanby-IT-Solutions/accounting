import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { resolve } from "node:path"
import test from "node:test"

const repoRoot = resolve(import.meta.dirname, "../..")
const composeAvailable =
	spawnSync("docker", ["compose", "version"], { stdio: "ignore" }).status === 0
const token = "synthetic-compose-validation-token-000000000"
const emptyEnvFile = process.platform === "win32" ? "NUL" : "/dev/null"

function deploymentConfig(settings = {}) {
	// Ignore real deployment env files and never render service secrets.
	const env = { ...process.env, PADDLEOCR_TOKEN: token }
	for (const key of [
		"APP_URL",
		"CORS_ORIGINS",
		"BETTER_AUTH_TRUSTED_ORIGINS",
		"GATEWAY_BIND",
		"GATEWAY_PORT",
	])
		delete env[key]
	return JSON.parse(
		execFileSync(
			"docker",
			["compose", "--env-file", emptyEnvFile, "config", "--no-env-resolution", "--format", "json"],
			{ cwd: repoRoot, env: { ...env, ...settings }, encoding: "utf8" }
		)
	)
}

for (const [label, settings, origin] of [
	["production default", {}, "https://qaccounting.quanbyit.com"],
	["staging override", { APP_URL: "https://qcas.quanbyit.com" }, "https://qcas.quanbyit.com"],
	[
		"staging override with empty optional lists",
		{
			APP_URL: "https://qcas.quanbyit.com",
			CORS_ORIGINS: "",
			BETTER_AUTH_TRUSTED_ORIGINS: "",
		},
		"https://qcas.quanbyit.com",
	],
	["custom domain", { APP_URL: "https://accounts.example.test" }, "https://accounts.example.test"],
]) {
	test(
		`Compose keeps browser URLs, auth and internal upstream consistent for ${label}`,
		{
			skip: !composeAvailable && "Docker Compose CLI is unavailable",
		},
		() => {
			const { web, backend, "ocr-worker": worker } = deploymentConfig(settings).services
			for (const values of [web.build.args, web.environment]) {
				assert.equal(values.NEXT_PUBLIC_APP_URL, origin)
				assert.equal(values.NEXT_PUBLIC_API_BASE_URL, `${origin}/api`)
				assert.equal(values.NEXT_PUBLIC_API_VERSION, "v1")
			}
			assert.equal(web.environment.API_BASE_URL, "http://backend:3000/api")
			assert.equal(web.environment.API_VERSION, "v1")
			for (const key of ["CORS_ORIGINS", "BETTER_AUTH_TRUSTED_ORIGINS", "FRONTEND_URL"]) {
				assert.equal(backend.environment[key], origin)
			}
			assert.equal(backend.environment.PADDLEOCR_TOKEN, token)
			assert.equal(worker.environment.PADDLEOCR_TOKEN, token)
		}
	)
}

test(
	"Compose permits explicit staging API origins while keeping browser cookies on the frontend",
	{
		skip: !composeAvailable && "Docker Compose CLI is unavailable",
	},
	() => {
		const origin = "https://qcas.quanbyit.com"
		const origins = `${origin},https://qcas-be.quanbyit.com`
		for (const trustedOrigins of [undefined, origins, origin]) {
			const { web, backend } = deploymentConfig({
				APP_URL: origin,
				CORS_ORIGINS: origins,
				...(trustedOrigins ? { BETTER_AUTH_TRUSTED_ORIGINS: trustedOrigins } : {}),
			}).services
			assert.equal(backend.environment.CORS_ORIGINS, origins)
			assert.equal(backend.environment.BETTER_AUTH_TRUSTED_ORIGINS, trustedOrigins ?? origins)
			assert.equal(backend.environment.FRONTEND_URL, origin)
			assert.equal(web.build.args.NEXT_PUBLIC_API_BASE_URL, `${origin}/api`)
			assert.equal(web.environment.API_BASE_URL, "http://backend:3000/api")
		}
	}
)

test(
	"Compose starts the core app without waiting for OCR model readiness",
	{
		skip: !composeAvailable && "Docker Compose CLI is unavailable",
	},
	() => {
		const { services } = deploymentConfig()
		const visited = new Set()
		function checkDependencies(name) {
			if (visited.has(name)) return
			visited.add(name)
			for (const dependency of Object.keys(services[name].depends_on ?? {})) {
				assert.notEqual(dependency, "ocr-worker", `${name} must not wait for OCR startup`)
				checkDependencies(dependency)
			}
		}
		for (const name of ["backend", "web", "gateway"]) checkDependencies(name)
		assert.ok(services["ocr-worker"].healthcheck.test.some(value => value.includes("/ready")))
		assert.equal(services["ocr-worker"].restart, "unless-stopped")
	}
)

test(
	"Compose preserves both nginx upstream ports through the gateway and keeps app containers private",
	{
		skip: !composeAvailable && "Docker Compose CLI is unavailable",
	},
	() => {
		const { services } = deploymentConfig()
		for (const name of ["web", "backend", "ocr-worker"]) {
			assert.equal(services[name].ports?.length ?? 0, 0, `${name} must remain internal`)
		}
		assert.equal(services.gateway.ports.length, 2)
		assert.deepEqual(services.gateway.ports.map(port => port.published).sort(), ["3000", "3001"])
		for (const port of services.gateway.ports) {
			assert.equal(port.host_ip, "127.0.0.1")
			assert.equal(port.target, 80)
		}
		assert.ok(
			services.gateway.volumes.some(
				volume => volume.target === "/etc/nginx/conf.d/default.conf" && volume.read_only
			)
		)
		const remote = deploymentConfig({ GATEWAY_BIND: "0.0.0.0", GATEWAY_PORT: "8088" })
		assert.deepEqual(remote.services.gateway.ports.map(port => port.published).sort(), [
			"3000",
			"8088",
		])
		for (const port of remote.services.gateway.ports) {
			assert.equal(port.host_ip, "0.0.0.0")
			assert.equal(port.target, 80)
		}
	}
)
