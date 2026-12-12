import { ExecutionContext, RequestMethod, StreamableFile } from "@nestjs/common"
import {
	GUARDS_METADATA,
	HEADERS_METADATA,
	PATH_METADATA,
	VERSION_METADATA,
} from "@nestjs/common/constants"
import { ConfigService } from "@nestjs/config"
import { createHash } from "node:crypto"

import { QlegalAccessGuard } from "@/common/qlegal/qlegal-access"

import { SalesInvoiceOfficialReceiptController } from "./sales-invoice-official-receipt.controller"

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
jest.mock("@repo/db/schema", () => ({ users: { id: "id" } }))
jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn(), ORPCError: class extends Error {} }))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	OptionalAuth: () => require("@nestjs/common").SetMetadata("OPTIONAL", true),
	Session: () => () => undefined,
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { salesInvoices: new Proxy({}, { get: () => ({}) }) },
}))
jest.mock("./qlegal-service-invoices.service", () => ({ QlegalServiceInvoicesService: class {} }))
jest.mock("./sales-invoice-official-receipt.service", () => ({
	SalesInvoiceOfficialReceiptService: class {},
}))

const key = `qlegal_${"synthetic-key-test-".repeat(3)}`
const bytes = Buffer.from("%PDF-1.7\nsame saved artifact")

function setup(headers: Record<string, unknown>, session?: unknown, companyId = "company-a") {
	const guard = new QlegalAccessGuard(
		new ConfigService({
			QLEGAL_API_KEY_SHA256: createHash("sha256").update(key).digest("hex"),
			QLEGAL_USER_ID: "integration-actor",
			QLEGAL_COMPANY_ID: "company-a",
		})
	)
	const query = {
		from: jest.fn().mockReturnThis(),
		where: jest.fn().mockReturnThis(),
		limit: jest
			.fn()
			.mockResolvedValue([
				{ id: "integration-actor", companyId, isSuspended: false, lockedAt: null },
			]),
	}
	Object.defineProperty(guard, "db", { value: { select: () => query } })
	const request: { headers: Record<string, unknown>; session?: unknown; qlegalActorId?: string } = {
		headers,
		session,
	}
	const context = { switchToHttp: () => ({ getRequest: () => request }) } as ExecutionContext
	const saved = { getPdfContent: jest.fn().mockResolvedValue(bytes) }
	const controller = new SalesInvoiceOfficialReceiptController({} as never, saved as never)
	return {
		request,
		saved,
		async download() {
			await guard.canActivate(context)
			return controller.getQlegalInvoicePdfContent(10, request.qlegalActorId!)
		},
	}
}

describe("QLegal saved-PDF content endpoint", () => {
	it("protects the versioned content route with the mandatory key/session guard and private response headers", () => {
		const handler = SalesInvoiceOfficialReceiptController.prototype.getQlegalInvoicePdfContent
		expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
			"sales-invoice-official-receipt/qlegal/service-invoices/:id/pdf/content"
		)
		expect(Reflect.getMetadata("method", handler)).toBe(RequestMethod.GET)
		expect(Reflect.getMetadata(VERSION_METADATA, handler)).toBe("1")
		expect(Reflect.getMetadata("OPTIONAL", handler)).toBe(true)
		expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(QlegalAccessGuard)
		expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toEqual(
			expect.arrayContaining([
				{ name: "Cache-Control", value: "private, no-store" },
				{ name: "X-Content-Type-Options", value: "nosniff" },
			])
		)
	})
	it.each([
		["an API key without cookies", { "x-qlegal-api-key": key }, undefined, "integration-actor"],
		[
			"a browser session without an API key",
			{},
			{ user: { id: "browser-actor" } },
			"browser-actor",
		],
	] as const)(
		"serves the same stored PDF through %s",
		async (_label, headers, session, actorId) => {
			const fixture = setup(headers, session)
			const file = await fixture.download()
			expect(fixture.saved.getPdfContent).toHaveBeenCalledWith(10, actorId)
			expect(file).toBeInstanceOf(StreamableFile)
			expect(file.getHeaders()).toMatchObject({
				type: "application/pdf",
				disposition: 'attachment; filename="service-invoice-10.pdf"',
				length: bytes.length,
			})
			const chunks: Buffer[] = []
			for await (const chunk of file.getStream()) chunks.push(chunk)
			expect(Buffer.concat(chunks)).toEqual(bytes)
		}
	)
	it.each([{}, { "x-qlegal-api-key": "invalid-key" }])(
		"rejects missing or invalid credentials before reading PDF content",
		async headers => {
			const fixture = setup(headers)
			await expect(fixture.download()).rejects.toMatchObject({ status: 401 })
			expect(fixture.saved.getPdfContent).not.toHaveBeenCalled()
		}
	)
	it("rejects an integration account reassigned to another company", async () => {
		const fixture = setup({ "x-qlegal-api-key": key }, undefined, "company-b")
		await expect(fixture.download()).rejects.toMatchObject({ status: 401 })
		expect(fixture.saved.getPdfContent).not.toHaveBeenCalled()
	})
})
