// RON-465: the sandbox and e2e stack must start and stop processes on Windows.
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { test } from "node:test"

import { killTree, pnpmCommand } from "../../packages/e2e-web/scripts/stack.mjs"

test("pnpm runs without a shell off Windows, and through one on Windows", () => {
	assert.deepEqual(pnpmCommand(["turbo", "run"], "linux"), ["pnpm", ["turbo", "run"], {}])
	assert.deepEqual(pnpmCommand(["--filter=@repo/db^...", "C:\\a b\\c.json"], "win32"), [
		'pnpm "--filter=@repo/db^..." "C:\\a b\\c.json"',
		[],
		{ shell: true },
	])
})

test("pnpm can be spawned on this platform", () => {
	const [command, args, options] = pnpmCommand(["--version"])
	const result = spawnSync(command, args, { ...options, encoding: "utf8" })
	assert.equal(result.status, 0, String(result.error ?? result.stderr))
})

test("killTree ends a child and its own child", { timeout: 20_000 }, async () => {
	const script = `
		const { spawn } = require("node:child_process")
		const inner = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "inherit" })
		console.log(inner.pid)
		setInterval(() => {}, 1000)
	`
	const child = spawn(process.execPath, ["-e", script], {
		stdio: ["ignore", "pipe", "ignore"],
		detached: process.platform !== "win32",
	})
	const innerPid = await new Promise(resolve =>
		child.stdout.once("data", data => resolve(Number(String(data).trim())))
	)
	// "close" waits for the grandchild too: it holds the same stdout pipe.
	const closed = new Promise(resolve => child.once("close", resolve))
	killTree(child.pid)
	await closed
	assert.throws(() => process.kill(innerPid, 0))
})
