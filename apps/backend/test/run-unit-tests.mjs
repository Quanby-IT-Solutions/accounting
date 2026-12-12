import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { run } from "jest"

// Some unit-test dependency graphs construct a database client on import.
process.env.DATABASE_URL = "postgres://ci:ci@127.0.0.1:1/ci_unreachable"

const { jest } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
const backendSourcePrefix = "apps/backend/src/"
const quarantine = readFileSync(
	new URL("../../../.github/ci-quarantine.txt", import.meta.url),
	"utf8"
)
	.split(/\r?\n/)
	.filter(path => path.startsWith(backendSourcePrefix))
	.map(
		path =>
			`<rootDir>/${path.slice(backendSourcePrefix.length).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`
	)

const config = {
	...jest,
	rootDir: fileURLToPath(new URL(`../${jest.rootDir}/`, import.meta.url)),
	testPathIgnorePatterns: [...(jest.testPathIgnorePatterns ?? ["/node_modules/"]), ...quarantine],
}

await run(["--config", JSON.stringify(config), ...process.argv.slice(2)])
