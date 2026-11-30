import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import ts from "typescript"

// Coverage over the registered surface catches a dropped class guard even if a
// handler's service mock has no data. The guard's actor policy is tested separately.
describe("legacy HTTP controller isolation coverage", () => {
	it.each(["treasury", "reconciliation"])(
		"protects %s until its legacy ownership is mapped",
		moduleName => {
			const path = resolve(__dirname, "../../modules/v1", moduleName, `${moduleName}.controller.ts`)
			const source = ts.createSourceFile(
				path,
				readFileSync(path, "utf8"),
				ts.ScriptTarget.Latest,
				true
			)
			const controller = source.statements.find(ts.isClassDeclaration)!
			const guard = ts
				.getDecorators(controller)
				?.some(
					decorator =>
						ts.isCallExpression(decorator.expression) &&
						decorator.expression.expression.getText(source) === "PlatformAdministration"
				)
			expect(guard).toBe(true)
		}
	)

	it.each(["x-readings", "z-readings"])(
		"scopes %s to the workspace page instead of platform administration",
		moduleName => {
			const path = resolve(__dirname, "../../modules/v1", moduleName, `${moduleName}.controller.ts`)
			const source = readFileSync(path, "utf8")
			expect(source).not.toContain("PlatformAdministration")
			expect(source).toContain("RequireAnyPage")
			expect(source).toContain(`"/accounting/${moduleName.replace("-readings", "-reading")}"`)
		}
	)
})
