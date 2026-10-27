import { readdir, readFile, stat } from "node:fs/promises"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"

// WAPT-03 regression markers: fixture identities and internal schemas that must
// never be bundled into publicly downloadable browser JavaScript/source maps.
export const FORBIDDEN_CLIENT_MARKERS = [
	"admin@quanby.com",
	"superadmin@quanby.test",
	"192.168.1.10",
	"192.168.1.16",
	"192.168.1.25",
	"10.0.0.5",
	"009-761-445-000",
	"Quanby Demo Retail Corporation",
	"BKP-NIGHTLY-0608",
	"AUD-2026-0001",
	"TASK-2026-0001",
	"RIS-2026-03-001",
	"demo@example.test",
	"landing-demo",
	"OR-SAMPLE-000001",
	"TXN-SAMPLE-000001",
	"RF-SAMPLE-",
	"RET-SAMPLE-",
	"VOID-SAMPLE-",
	"ipTerminal",
	"grossPayroll",
	"scheduleCount",
]

async function publicScripts(directory) {
	const files = []
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = resolve(directory, entry.name)
		if (entry.isDirectory()) files.push(...(await publicScripts(path)))
		else if (/\.(?:js|map)$/.test(entry.name)) files.push(path)
	}
	return files
}

export async function checkClientBundle(distDirectory) {
	const directory = resolve(distDirectory, "static")
	if (!(await stat(directory)).isDirectory()) {
		throw new Error(`Missing Next.js static output: ${directory}`)
	}
	const files = await publicScripts(directory)
	if (!files.some(file => file.endsWith(".js"))) {
		throw new Error(`No browser JavaScript found in ${directory}; build the web app first.`)
	}
	const violations = []
	for (const file of files) {
		const source = await readFile(file, "utf8")
		for (const marker of FORBIDDEN_CLIENT_MARKERS) {
			if (source.includes(marker)) violations.push({ file, marker })
		}
	}
	return { filesChecked: files.length, violations }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	try {
		const result = await checkClientBundle(process.argv[2] ?? "apps/web/.next")
		if (result.violations.length) {
			console.error("Client bundle contains prohibited fixture data or internal schemas:")
			for (const { file, marker } of result.violations) console.error(`${file}: ${marker}`)
			process.exitCode = 1
		} else {
			console.log(`Client bundle exposure check passed (${result.filesChecked} files).`)
		}
	} catch (error) {
		console.error(error.message)
		process.exitCode = 1
	}
}
