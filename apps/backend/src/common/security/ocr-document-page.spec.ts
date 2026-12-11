/**
 * INV-12 and INV-13 (P15): an OCR scan of a sales invoice needs an invoice
 * entry page, and a refusal is audited. Scans of other document types keep
 * their earlier rules. A new file: AGENTS.md keeps existing tests unmodified.
 */
import type { ExecutionContext } from "@nestjs/common"
import type { Reflector } from "@nestjs/core"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { resolveWorkspaceAccess } from "@repo/db/workspace-access"

import { isPlatformAdministrator, requireHomeActor } from "./actor-policy"
import { AUDIT_PAGE_DENIAL, recordPageDenial } from "./audit-page-denial"
import { FreshActorGuard } from "./fresh-actor.guard"
import {
	forgetOcrUploadType,
	OCR_INVOICE_PAGE_DENIAL,
	OCR_INVOICE_PAGES,
	ocrDocumentTypeOf,
	rememberOcrUploadType,
} from "./ocr-document-page"
import { requiredActionPages, requirementApplies } from "./page-access"
import { REQUIRED_PAGE_ACCESS, type PageAccessRequirement } from "./require-any-page"

jest.mock("@repo/auth", () => ({ getAuth: jest.fn() }))
jest.mock("better-auth/node", () => ({ fromNodeHeaders: (headers: unknown) => headers }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/db/schema", () => ({
	sessions: { id: "id", userId: "userId", expiresAt: "expiresAt" },
	userPageAccess: { userId: "userId", routePath: "routePath" },
}))
jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../packages/contracts/src/app-routes")
)
jest.mock("./actor-policy", () => ({
	...jest.requireActual("./actor-policy"),
	requireHomeActor: jest.fn(),
	isPlatformAdministrator: jest.fn(() => false),
}))
jest.mock("@repo/db/workspace-access", () => ({
	...jest.requireActual("../../../../../packages/db/src/workspace-access"),
	resolveWorkspaceAccess: jest.fn(),
}))
jest.mock("./audit-page-denial", () => ({
	...jest.requireActual("./audit-page-denial"),
	recordPageDenial: jest.fn(),
}))

const OCR: PageAccessRequirement = { ocrDocument: true }
const UPLOAD_ID = "8a058684-26f7-4dd6-91de-5537456049ac"
const accountant = { id: "a", companyId: "company-a", role: "accountant", isAdmin: false }

function fixture(request: Record<string, unknown>, grants: string[] = [], overrides = {}) {
	;(requireHomeActor as jest.Mock).mockResolvedValue({
		...accountant,
		mustChangePassword: false,
		...overrides,
	})
	jest.mocked(resolveWorkspaceAccess).mockImplementation(async (_db, input) => ({
		companyId: input.homeCompanyId ?? null,
		homeCompanyId: input.homeCompanyId ?? null,
		role: input.homeRole,
		isAdmin: input.homeIsAdmin,
		isClientWorkspace: false,
		workspaceRole: null,
		isFirmAdmin: false,
		isReadOnlyWorkspace: false,
	}))
	const session = { user: { id: "a", role: "accountant" }, session: { id: "session-a" } }
	;(getAuth as jest.Mock).mockReturnValue({
		api: { getSession: jest.fn().mockResolvedValue(session) },
	})
	const limit = jest.fn().mockResolvedValue([{ id: "session-a" }])
	const loadGrants = jest.fn(async () => grants.map(routePath => ({ routePath })))
	;(createDBClient as jest.Mock).mockReturnValue({
		select: (selection: { routePath?: unknown }) => ({
			from: () => ({ where: selection.routePath ? loadGrants : () => ({ limit }) }),
		}),
	})
	const incoming: any = {
		method: "POST",
		path: "/api/v1/ocr/uploads",
		headers: {},
		session,
		...request,
	}
	const context = {
		getType: () => "http",
		getHandler: () => ({}),
		getClass: () => ({}),
		switchToHttp: () => ({ getRequest: () => incoming }),
	} as ExecutionContext
	const guard = new FreshActorGuard({
		getAllAndOverride: (key: string) =>
			key === REQUIRED_PAGE_ACCESS
				? OCR
				: key === AUDIT_PAGE_DENIAL
					? OCR_INVOICE_PAGE_DENIAL
					: undefined,
	} as unknown as Reflector)
	return { guard, context, request: incoming, loadGrants }
}

beforeEach(() => {
	jest.mocked(recordPageDenial).mockReset()
	jest.mocked(isPlatformAdministrator).mockReturnValue(false)
	forgetOcrUploadType(UPLOAD_ID)
})

describe("OCR document type of a scan request (INV-12)", () => {
	it("reads the body on create, ?type= on a direct scan and the upload on a part or process", () => {
		expect(ocrDocumentTypeOf({ body: { documentType: "invoices" } })).toBe("invoices")
		expect(ocrDocumentTypeOf({ query: { type: "receipts" } })).toBe("receipts")
		expect(ocrDocumentTypeOf({ params: { id: UPLOAD_ID } })).toBeUndefined()
		rememberOcrUploadType(UPLOAD_ID, "invoices")
		// A part or process never takes the type from its own body.
		expect(
			ocrDocumentTypeOf({ params: { id: UPLOAD_ID }, body: { documentType: "receipts" } })
		).toBe("invoices")
		forgetOcrUploadType(UPLOAD_ID)
		expect(ocrDocumentTypeOf({ params: { id: UPLOAD_ID } })).toBeUndefined()
		expect(ocrDocumentTypeOf({ body: [{ documentType: "invoices" }] })).toBeUndefined()
		expect(ocrDocumentTypeOf({ query: { type: ["invoices"] } })).toBeUndefined()
	})

	it("requires the invoice entry pages only for a sales invoice scan", () => {
		const invoice = { body: { documentType: "invoices" } }
		expect(requirementApplies(OCR, invoice)).toBe(true)
		expect(requiredActionPages(OCR, invoice)).toEqual(OCR_INVOICE_PAGES)
		expect(OCR_INVOICE_PAGES).toEqual([
			"/accounting/sales-invoice",
			"/accounting/sales-invoice-official-receipt",
		])
		for (const other of ["purchase-invoices", "receipts", "bank-statements", "time-sheets"]) {
			expect(requirementApplies(OCR, { body: { documentType: other } })).toBe(false)
			expect(requiredActionPages(OCR, { body: { documentType: other } })).toEqual([])
		}
		// Other requirements are unchanged.
		expect(requirementApplies({ routes: ["/accounting/sales-invoice"] }, {})).toBe(true)
		expect(requirementApplies({ customerMutation: true }, {})).toBe(true)
	})
})

describe("OCR invoice scan page grant (INV-12 AC5, INV-13 AC6)", () => {
	it("refuses POST /ocr/uploads for an invoice without an invoice entry page, and audits it once", async () => {
		const s = fixture({ body: { documentType: "invoices", filename: "INV12 private.png" } }, [
			"/dashboard",
		])
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		expect(s.request.currentActor).toBeUndefined()
		expect(recordPageDenial).toHaveBeenCalledTimes(1)
		expect(recordPageDenial).toHaveBeenCalledWith(
			expect.objectContaining({ id: "a" }),
			OCR,
			s.request,
			{ module: "sales-invoice", entityName: "Sales invoice OCR upload" },
			"page_grant"
		)
	})

	it.each(["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"])(
		"accepts an invoice scan with the %s page",
		async grant => {
			const s = fixture({ body: { documentType: "invoices" } }, [grant])
			await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			expect(recordPageDenial).not.toHaveBeenCalled()
		}
	)

	it("leaves the other document types as they were: no page check, no audit", async () => {
		for (const documentType of [
			"purchase-invoices",
			"receipts",
			"bank-statements",
			"time-sheets",
		]) {
			const s = fixture({ body: { documentType } }, ["/dashboard"])
			await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
			expect(s.loadGrants).not.toHaveBeenCalled()
		}
		expect(recordPageDenial).not.toHaveBeenCalled()
	})

	it("refuses a part or process of an invoice upload without the page, using the upload's type", async () => {
		rememberOcrUploadType(UPLOAD_ID, "invoices")
		for (const path of [
			`/api/v1/ocr/uploads/${UPLOAD_ID}/parts/0`,
			`/api/v1/ocr/uploads/${UPLOAD_ID}/process`,
		]) {
			const s = fixture({ path, params: { id: UPLOAD_ID }, body: {} }, ["/dashboard"])
			await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		}
		expect(recordPageDenial).toHaveBeenCalledTimes(2)
		rememberOcrUploadType(UPLOAD_ID, "receipts")
		const s = fixture(
			{ path: `/api/v1/ocr/uploads/${UPLOAD_ID}/process`, params: { id: UPLOAD_ID }, body: {} },
			["/dashboard"]
		)
		await expect(s.guard.canActivate(s.context)).resolves.toBe(true)
		expect(recordPageDenial).toHaveBeenCalledTimes(2)
	})

	it("checks ?type= on the direct source-document scan", async () => {
		const s = fixture({ path: "/api/v1/ocr/source-document", query: { type: "invoices" } }, [
			"/dashboard",
		])
		await expect(s.guard.canActivate(s.context)).rejects.toMatchObject({ status: 403 })
		expect(recordPageDenial).toHaveBeenCalledTimes(1)
	})

	it("audits a read-only client workspace's invoice scan, but not its other scans", async () => {
		const viewer = {
			companyId: "client-a",
			homeCompanyId: "company-a",
			role: "super_administrator" as const,
			isAdmin: false,
			isClientWorkspace: true,
			workspaceRole: "viewer" as const,
			isFirmAdmin: false,
			isReadOnlyWorkspace: true,
		}
		const invoice = fixture({ body: { documentType: "invoices" } })
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(viewer)
		await expect(invoice.guard.canActivate(invoice.context)).rejects.toThrow("read-only")
		expect(recordPageDenial).toHaveBeenCalledTimes(1)
		expect(jest.mocked(recordPageDenial).mock.calls[0]?.[4]).toBe("read_only_workspace")
		const receipt = fixture({ body: { documentType: "receipts" } })
		jest.mocked(isPlatformAdministrator).mockReturnValue(true)
		jest.mocked(resolveWorkspaceAccess).mockResolvedValue(viewer)
		await expect(receipt.guard.canActivate(receipt.context)).rejects.toThrow("read-only")
		expect(recordPageDenial).toHaveBeenCalledTimes(1)
	})
})
