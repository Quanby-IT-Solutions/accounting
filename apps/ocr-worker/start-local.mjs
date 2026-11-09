import { spawn } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

// Reuse the application's local token without printing it or changing .env files.
const directory = dirname(fileURLToPath(import.meta.url))
const backend = resolve(directory, "../backend")
const require = createRequire(resolve(backend, "package.json"))
let backendEnvironment = {}
try {
	backendEnvironment = require("dotenv").parse(readFileSync(resolve(backend, ".env")))
} catch (error) {
	if (error.code !== "ENOENT") throw error
}
const python = resolve(
	directory,
	".venv",
	process.platform === "win32" ? "Scripts/python.exe" : "bin/python"
)
const child = spawn(python, ["-m", "worker"], {
	cwd: directory,
	env: {
		...process.env,
		PADDLEOCR_TOKEN: process.env.PADDLEOCR_TOKEN ?? backendEnvironment.PADDLEOCR_TOKEN ?? "",
		PADDLEOCR_MODEL_DIR: process.env.PADDLEOCR_MODEL_DIR ?? resolve(directory, ".cache/models"),
		PADDLEOCR_HOST: process.env.PADDLEOCR_HOST ?? "127.0.0.1",
		PADDLEOCR_PORT: process.env.PADDLEOCR_PORT ?? "8001",
	},
	stdio: "inherit",
	windowsHide: true,
})
child.on("error", () => {
	console.error(
		"The OCR worker could not start. Verify its Python 3.12 .venv and installed dependencies."
	)
	process.exitCode = 1
})
child.on("exit", code => {
	process.exitCode = code ?? 1
})
