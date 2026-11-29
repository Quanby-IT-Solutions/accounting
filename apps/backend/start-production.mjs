import { spawn } from "node:child_process"
import { constants } from "node:os"
import { fileURLToPath, pathToFileURL } from "node:url"

const schemaCommand = fileURLToPath(
	new URL("../../packages/db/dist/module-schema-command.js", import.meta.url)
)
const serverEntry = fileURLToPath(new URL("./dist/main.js", import.meta.url))
const signalExitCode = signal => 128 + (constants.signals[signal] ?? 1)

/** Apply the reviewed additive upgrades before serving requests, without hiding a failed upgrade. */
export async function startProductionBackend({
	environment = process.env,
	upgradeEntry = schemaCommand,
	backendEntry = serverEntry,
	upgradeTimeoutMs = 90_000,
	shutdownTimeoutMs = 8_000,
	signalSource = process,
} = {}) {
	let activeChild
	let stoppingSignal
	let shutdownTimer
	const stop = signal => {
		stoppingSignal ??= signal
		activeChild?.kill(signal)
		shutdownTimer ??= setTimeout(() => activeChild?.kill("SIGKILL"), shutdownTimeoutMs)
		shutdownTimer.unref()
	}
	const onTerm = () => stop("SIGTERM")
	const onInt = () => stop("SIGINT")
	signalSource.on("SIGTERM", onTerm)
	signalSource.on("SIGINT", onInt)

	const run = (args, childEnvironment, timeoutMs) =>
		new Promise(resolve => {
			let child
			let timeout
			let forceKill
			let timedOut = false
			let settled = false
			const finish = (code, signal) => {
				if (settled) return
				settled = true
				clearTimeout(timeout)
				clearTimeout(forceKill)
				activeChild = undefined
				resolve({ code, signal, timedOut })
			}
			try {
				child = spawn(process.execPath, args, {
					env: childEnvironment,
					stdio: "inherit",
					shell: false,
				})
				activeChild = child
				child.once("error", () => finish(1))
				child.once("close", finish)
				if (timeoutMs) {
					timeout = setTimeout(() => {
						timedOut = true
						child.kill("SIGTERM")
						forceKill = setTimeout(() => child.kill("SIGKILL"), 1_000)
						forceKill.unref()
					}, timeoutMs)
					timeout.unref()
				}
			} catch {
				finish(1)
			}
		})

	try {
		const upgrade = await run([upgradeEntry, "--apply"], environment, upgradeTimeoutMs)
		if (stoppingSignal) return signalExitCode(stoppingSignal)
		const moduleSchema = upgrade.code === 0 && !upgrade.timedOut ? "ready" : "upgrade_required"
		process.stdout.write(
			`${JSON.stringify({
				code: "MODULE_SCHEMA_STARTUP",
				moduleSchema,
				...(upgrade.timedOut ? { timedOut: true } : {}),
			})}\n`
		)
		// Keep login and unaffected APIs available; schema-dependent APIs retain their real errors.
		const backend = await run([backendEntry], {
			...environment,
			QCAS_MODULE_SCHEMA_STATUS: moduleSchema,
		})
		return stoppingSignal
			? signalExitCode(stoppingSignal)
			: (backend.code ?? (backend.signal ? signalExitCode(backend.signal) : 1))
	} finally {
		clearTimeout(shutdownTimer)
		signalSource.off("SIGTERM", onTerm)
		signalSource.off("SIGINT", onInt)
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	startProductionBackend()
		.then(code => {
			process.exitCode = code
		})
		.catch(() => {
			process.stderr.write('{"code":"BACKEND_STARTUP_FAILED"}\n')
			process.exitCode = 1
		})
}
