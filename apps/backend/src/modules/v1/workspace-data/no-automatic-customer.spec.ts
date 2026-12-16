import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { INVOICE_SETUP_REQUIREMENTS } from "@/common/security/setup-completion"

const source = join(__dirname, "../../..")

describe("a new company starts with no customers", () => {
	it("no setup, workspace or customer route adds the walk-in customer", () => {
		const callers = readdirSync(source, { recursive: true, encoding: "utf8" })
			.filter(file => file.endsWith(".ts") && !file.endsWith(".spec.ts"))
			.filter(file => !file.endsWith("walk-in-customer.ts"))
			.filter(file => readFileSync(join(source, file), "utf8").includes("ensureWalkIn"))
		expect(callers).toEqual([])
	})

	it("having no customer never holds back invoice setup", () => {
		expect(INVOICE_SETUP_REQUIREMENTS).not.toContain("customers")
	})
})
