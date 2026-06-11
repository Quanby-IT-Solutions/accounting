import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { DiscountsService } from "@/modules/v1/discounts/discounts.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

describe("Discounts Service (e2e)", () => {
	let service: DiscountsService

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [DiscountsService],
		}).compile()

		service = moduleFixture.get(DiscountsService)
	})

	it("creates pending discount, approves, and reverses", async () => {
		const existing = await service.list({})
		expect(Array.isArray(existing)).toBe(true)
		expect(existing.length).toBeGreaterThan(0)

		const salesInvoiceId = existing[0]?.salesInvoiceId
		expect(salesInvoiceId).toBeGreaterThan(0)

		const created = await service.create({
			salesInvoiceId,
			discountType: "manual",
			rate: "0.20",
			notes: "e2e pending approval",
		})
		expect(["pending_approval", "applied"]).toContain(created.status)

		const applied =
			created.status === "pending_approval"
				? await service.approve({ id: created.id })
				: created
		expect(applied.status).toBe("applied")

		const reversed = await service.reverse({ id: applied.id, reason: "e2e reverse" })
		expect(reversed.status).toBe("reversed")
	})
})
