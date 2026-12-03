import { readFileSync, realpathSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, isAbsolute, resolve, sep } from "node:path"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../../packages/contracts/src")
const ts = createRequire(import.meta.url)("typescript")
const modules = new Map()

/** Evaluate trusted contract sources and their relative TypeScript imports without a build. */
export function loadContractModule(relativePath) {
	const requested = resolve(root, relativePath)
	const filename = realpathSync(
		requested.endsWith(".js") ? `${requested.slice(0, -3)}.ts` : requested
	)
	if (!filename.startsWith(`${root}${sep}`) || !filename.endsWith(".ts"))
		throw new Error("Contract fixtures may load only TypeScript sources inside contracts/src.")
	if (modules.has(filename)) return modules.get(filename).exports
	const module = { exports: {} }
	modules.set(filename, module)
	try {
		vm.runInNewContext(
			ts.transpileModule(readFileSync(filename, "utf8"), {
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
				fileName: filename,
			}).outputText,
			{
				module,
				exports: module.exports,
				URL,
				require(name) {
					if (!name.startsWith(".") || isAbsolute(name))
						throw new Error(`Unexpected external contract fixture import: ${name}`)
					return loadContractModule(resolve(dirname(filename), name))
				},
			},
			{ filename }
		)
		return module.exports
	} catch (error) {
		modules.delete(filename)
		throw error
	}
}
