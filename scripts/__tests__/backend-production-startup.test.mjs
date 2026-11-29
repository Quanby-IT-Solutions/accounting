import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import test from "node:test"

import { startProductionBackend } from "../../apps/backend/start-production.mjs"

async function fixture(t, upgradeSource, backendSource) {
	const directory = await mkdtemp(resolve(tmpdir(), "qcas-backend-startup-"))
	t.after(() => rm(directory, { force: true, recursive: true }))
	const output = resolve(directory, "backend-result.json")
	const started = resolve(directory, "child-started")
	const upgradeEntry = resolve(directory, "upgrade.mjs")
	const backendEntry = resolve(directory, "backend.mjs")
	await writeFile(upgradeEntry, upgradeSource)
	await writeFile(
		backendEntry,
		backendSource ??
			`import { writeFileSync } from "node:fs";
writeFileSync(process.env.STARTUP_RESULT, JSON.stringify({
  moduleSchema: process.env.QCAS_MODULE_SCHEMA_STATUS,
  database: process.env.DATABASE_URL,
  args: process.argv.slice(2),
}));
process.exitCode = Number(process.env.BACKEND_EXIT_CODE ?? 0);`
	)
	return {
		output,
		started,
		options: {
			upgradeEntry,
			backendEntry,
			environment: {
				...process.env,
				STARTUP_RESULT: output,
				STARTUP_STARTED: started,
				DATABASE_URL: "postgres://fixture.invalid/explicit_test_database",
				QCAS_MODULE_SCHEMA_STATUS: "ready",
			},
			signalSource: new EventEmitter(),
		},
	}
}

async function waitUntilStarted(path) {
	const deadline = Date.now() + 10_000
	while (Date.now() < deadline) {
		try {
			await readFile(path)
			return
		} catch (error) {
			if (error.code !== "ENOENT") throw error
		}
		await new Promise(resolve => setTimeout(resolve, 20))
	}
	assert.fail("Child process did not start")
}

test("reviewed --apply completes before the backend starts, preserves explicit environment and exit code", async t => {
	const { options, output } = await fixture(
		t,
		`import assert from "node:assert/strict";
assert.deepEqual(process.argv.slice(2), ["--apply"]);`
	)
	options.environment.BACKEND_EXIT_CODE = "7"
	assert.equal(await startProductionBackend(options), 7)
	assert.deepEqual(JSON.parse(await readFile(output, "utf8")), {
		moduleSchema: "ready",
		database: "postgres://fixture.invalid/explicit_test_database",
		args: [],
	})
	assert.equal(options.signalSource.listenerCount("SIGTERM"), 0)
	assert.equal(options.signalSource.listenerCount("SIGINT"), 0)
})

test("a failed upgrade still starts the backend with an explicit upgrade-required status", async t => {
	const { options, output } = await fixture(t, "process.exitCode = 17")
	assert.equal(await startProductionBackend(options), 0)
	assert.equal(JSON.parse(await readFile(output, "utf8")).moduleSchema, "upgrade_required")
})

test("a backend killed by an unexpected signal preserves the platform crash exit code", async t => {
	const { options } = await fixture(
		t,
		"process.exitCode = 0",
		'process.kill(process.pid, "SIGKILL")'
	)
	// Windows reports TerminateProcess as exit 1; Linux reports SIGKILL as 137.
	assert.equal(await startProductionBackend(options), process.platform === "win32" ? 1 : 137)
})

test("a hung upgrade is bounded and cannot prevent the backend from starting", async t => {
	const { options, output } = await fixture(
		t,
		`process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);`
	)
	assert.equal(await startProductionBackend({ ...options, upgradeTimeoutMs: 250 }), 0)
	assert.equal(JSON.parse(await readFile(output, "utf8")).moduleSchema, "upgrade_required")
})

test("termination during the upgrade stops the child and never starts the backend", async t => {
	const { options, started, output } = await fixture(
		t,
		`import { writeFileSync } from "node:fs";
writeFileSync(process.env.STARTUP_STARTED, "upgrade"); setInterval(() => {}, 1000);`
	)
	const running = startProductionBackend(options)
	await waitUntilStarted(started)
	options.signalSource.emit("SIGTERM")
	assert.equal(await running, 143)
	await assert.rejects(readFile(output), { code: "ENOENT" })
})

test("interrupting the running backend forwards the signal and cleans up handlers", async t => {
	const { options, started } = await fixture(
		t,
		"process.exitCode = 0",
		`import { writeFileSync } from "node:fs";
writeFileSync(process.env.STARTUP_STARTED, "backend"); setInterval(() => {}, 1000);`
	)
	const running = startProductionBackend(options)
	await waitUntilStarted(started)
	options.signalSource.emit("SIGINT")
	assert.equal(await running, 130)
	assert.equal(options.signalSource.listenerCount("SIGTERM"), 0)
	assert.equal(options.signalSource.listenerCount("SIGINT"), 0)
})

test("production image packages the wrapper and Compose allows time for its bounded upgrade", async () => {
	const dockerfile = await readFile(
		new URL("../../apps/backend/Dockerfile", import.meta.url),
		"utf8"
	)
	const compose = await readFile(new URL("../../docker-compose.yml", import.meta.url), "utf8")
	assert.match(
		dockerfile,
		/COPY --from=prepare[^\n]*out\/full\/apps\/backend\/start-production\.mjs/
	)
	assert.match(dockerfile, /CMD \["node", "apps\/backend\/start-production\.mjs"\]/)
	assert.match(dockerfile, /--start-period=120s/)
	assert.match(compose, /start_period: 120s/)
})
