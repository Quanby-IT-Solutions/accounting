import { createHash } from "node:crypto"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireBirMonitoringAccess } from "@/common/security/bir-monitoring-access"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { captureArchiveSources, captureDataset, readCheckpoint } from "./taxpayer-export.repository"
import { TaxpayerExportService } from "./taxpayer-export.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/modules/s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/bir-monitoring-access", () => ({
	requireBirMonitoringAccess: jest.fn(),
}))
jest.mock("@/common/security/company-branch-scope", () => ({
	requireCompanyBranchScope: jest.fn(),
}))
jest.mock("./taxpayer-export.repository", () => ({
	captureArchiveSources: jest.fn(),
	captureDataset: jest.fn(),
	readCheckpoint: jest.fn(),
}))

const capturedAt = "2026-12-07T02:30:00.000000Z"
const companyId = "test-seller"
const documentId = "b7ef5c58-4faf-4c5c-8c39-88307ce8380d"
const pdf = Buffer.from("%PDF-1.4 Synthetic invoice fixture")
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex")

function fixture() {
	const execute = jest.fn().mockResolvedValue({ rows: [{ capturedAt }] })
	const transaction = jest.fn(async callback => callback({ execute }))
	const storage = { getFile: jest.fn().mockResolvedValue(pdf) }
	const service = Object.create(TaxpayerExportService.prototype) as TaxpayerExportService
	Object.assign(service, { db: { transaction }, storage })
	const scope = {
		companyId,
		branchId: null as number | null,
		actor: {
			id: "test-admin",
			isAdmin: true,
			homeCompanyId: companyId,
			isFirmAdmin: false,
			isClientWorkspace: false,
			workspaceRole: null as "administrator" | "viewer" | null,
		},
	}
	const source = {
		id: documentId,
		invoiceId: 3,
		key: `documents/${companyId}/3/invoice/${documentId}.pdf`,
		kind: "invoice",
		status: "ready",
		sha256: digest(pdf),
		byteSize: pdf.length,
		replica: "archiveOriginal" as const,
	}
	jest.mocked(requireCompanyBranchScope).mockResolvedValue(scope as never)
	jest.mocked(captureArchiveSources).mockResolvedValue([source])
	jest.mocked(captureDataset).mockImplementation(async (_tx, id, output) => {
		output.add("company", 1, JSON.stringify([{ id }]))
	})
	return { service, transaction, storage, scope, source }
}

const request = () => new AbortController().signal

beforeEach(() => {
	jest.resetAllMocks()
	jest.mocked(recordWorkspaceAudit).mockResolvedValue(5)
})

it("requires an explicit company grant before preparing an officer package and audits the successful export", async () => {
	const f = fixture()
	jest.mocked(requireBirMonitoringAccess).mockResolvedValue({
		actor: { id: "officer", name: "Officer", role: "accountant" },
		companyIds: [companyId],
	} as never)
	await expect(
		f.service.exportForOfficer("officer", "other", request(), "records")
	).rejects.toMatchObject({ status: 403 })
	expect(f.transaction).not.toHaveBeenCalled()

	jest.mocked(recordWorkspaceAudit).mockResolvedValue(5)
	const result = await f.service.exportForOfficer("officer", companyId, request(), "records")
	expect(result.digest).toBe(digest(result.bytes))
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId,
			userId: "officer",
			module: "bir-monitoring",
			action: "export",
		})
	)
	expect(captureArchiveSources).not.toHaveBeenCalled()

	jest.mocked(recordWorkspaceAudit).mockResolvedValue(null)
	await expect(
		f.service.exportForOfficer("officer", companyId, request(), "records")
	).rejects.toMatchObject({ status: 503 })
})

it("withholds the export if officer authorization changes while preparing the package", async () => {
	const f = fixture()
	const actor = { id: "officer", name: "Officer", role: "accountant" }
	jest
		.mocked(requireBirMonitoringAccess)
		.mockResolvedValueOnce({ actor, companyIds: [companyId] } as never)
		.mockResolvedValueOnce({ actor, companyIds: ["different-company"] } as never)
	await expect(
		f.service.exportForOfficer("officer", companyId, request(), "records")
	).rejects.toMatchObject({ status: 403 })
	expect(captureDataset).toHaveBeenCalled()
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("binds the export and audit event to the authorized company and verifies the archived PDF", async () => {
	const f = fixture()
	const result = await f.service.export("test-admin", request())
	expect(f.transaction).toHaveBeenCalledWith(expect.any(Function), {
		isolationLevel: "repeatable read",
		accessMode: "read only",
	})
	expect(captureDataset).toHaveBeenCalledWith(
		expect.anything(),
		companyId,
		expect.anything(),
		expect.anything()
	)
	expect(captureArchiveSources).toHaveBeenCalledWith(expect.anything(), companyId)
	expect(f.storage.getFile).toHaveBeenCalledWith(f.source.key, pdf.length, expect.anything())
	expect(JSON.parse(result.bytes.toString())).toMatchObject({
		manifest: { companyId, capturedAt, version: 1 },
		data: {
			pdfs: [
				{
					sourceId: documentId,
					invoiceId: 3,
					replica: "archiveOriginal",
					base64: pdf.toString("base64"),
					sha256: f.source.sha256,
					byteSize: pdf.length,
				},
			],
		},
	})
	expect(result.digest).toBe(digest(result.bytes))
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId,
			userId: "test-admin",
			action: "export",
			newValues: expect.objectContaining({ sha256: result.digest, pdfCount: 1 }),
		})
	)
})

it("exports all structured records with explicit PDF exclusions even when PDF archives are unavailable", async () => {
	const f = fixture()
	jest.mocked(captureArchiveSources).mockRejectedValue(new Error("Missing archived PDF"))
	const run = f.service.export.bind(f.service) as (
		actorId: string,
		signal: AbortSignal,
		mode: "records"
	) => ReturnType<TaxpayerExportService["export"]>
	const result = await run("test-admin", request(), "records")
	expect(captureArchiveSources).not.toHaveBeenCalled()
	expect(f.storage.getFile).not.toHaveBeenCalled()
	expect(readCheckpoint).not.toHaveBeenCalled()
	expect(captureDataset).toHaveBeenCalledWith(
		expect.anything(),
		companyId,
		expect.anything(),
		expect.anything()
	)
	const body = JSON.parse(result.bytes.toString())
	expect(body).toMatchObject({
		manifest: {
			companyId,
			mode: "records",
			scope: { type: "company", companyId },
			pdfEvidenceIncluded: false,
		},
		data: { company: [{ id: companyId }], pdfs: [] },
	})
	expect(body.manifest.exclusions).toContain(
		"PDF file contents are excluded from this records-only export; archive metadata and recorded hashes remain included."
	)
	expect(recordWorkspaceAudit).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({
			companyId,
			newValues: expect.objectContaining({
				mode: "records",
				pdfCount: 0,
				sha256: digest(result.bytes),
			}),
		})
	)
})

it.each(["non-admin", "branch", "unassigned platform admin", "viewer"])(
	"denies %s records-only access before taxpayer data reads",
	async denial => {
		const f = fixture()
		if (denial === "non-admin") f.scope.actor.isAdmin = false
		if (denial === "branch") f.scope.branchId = 3
		if (denial === "unassigned platform admin") f.scope.actor.homeCompanyId = "different-company"
		if (denial === "viewer") f.scope.actor.workspaceRole = "viewer"
		await expect(f.service.export("test-admin", request(), "records")).rejects.toMatchObject({
			status: 403,
		})
		expect(f.transaction).not.toHaveBeenCalled()
		expect(f.storage.getFile).not.toHaveBeenCalled()
	}
)

it("withholds a records-only package when its audit receipt cannot be saved", async () => {
	const f = fixture()
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("Audit unavailable"))
	const run = f.service.export.bind(f.service) as (
		actorId: string,
		signal: AbortSignal,
		mode: "records"
	) => ReturnType<TaxpayerExportService["export"]>
	await expect(run("test-admin", request(), "records")).rejects.toMatchObject({ status: 503 })
	expect(captureArchiveSources).not.toHaveBeenCalled()
	expect(f.storage.getFile).not.toHaveBeenCalled()
})

it("withholds a company package when the audit insert returns no receipt", async () => {
	const f = fixture()
	jest.mocked(recordWorkspaceAudit).mockResolvedValueOnce(null)
	await expect(f.service.export("test-admin", request(), "records")).rejects.toMatchObject({
		status: 503,
	})
})

it("withholds a company package if the administrator loses access before export", async () => {
	const f = fixture()
	jest.mocked(requireCompanyBranchScope).mockResolvedValueOnce(f.scope as never)
	jest.mocked(requireCompanyBranchScope).mockResolvedValueOnce({
		...f.scope,
		actor: { ...f.scope.actor, isAdmin: false },
	} as never)
	await expect(f.service.export("test-admin", request(), "records")).rejects.toMatchObject({
		status: 403,
	})
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("does not publish or audit records-only bytes when the caller cancels during capture", async () => {
	const f = fixture()
	const controller = new AbortController()
	jest.mocked(captureDataset).mockImplementationOnce(async (_tx, id, output) => {
		output.add("company", 1, JSON.stringify([{ id }]))
		controller.abort()
	})
	await expect(f.service.export("test-admin", controller.signal, "records")).rejects.toMatchObject({
		status: 503,
	})
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	expect(captureArchiveSources).not.toHaveBeenCalled()
	expect(f.storage.getFile).not.toHaveBeenCalled()
})

it.each(["non-admin", "branch", "unassigned platform admin", "viewer"])(
	"denies a %s export before querying taxpayer data",
	async denial => {
		const f = fixture()
		if (denial === "non-admin") f.scope.actor.isAdmin = false
		if (denial === "branch") f.scope.branchId = 3
		if (denial === "unassigned platform admin") f.scope.actor.homeCompanyId = "different-company"
		if (denial === "viewer") f.scope.actor.workspaceRole = "viewer"
		await expect(f.service.export("test-admin", request())).rejects.toMatchObject({ status: 403 })
		expect(f.transaction).not.toHaveBeenCalled()
		expect(f.storage.getFile).not.toHaveBeenCalled()
	}
)

it("denies a malformed cross-company PDF reference before reading storage", async () => {
	const f = fixture()
	f.source.key = f.source.key.replace(companyId, "other-company")
	await expect(f.service.export("test-admin", request())).rejects.toMatchObject({ status: 409 })
	expect(f.storage.getFile).not.toHaveBeenCalled()
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
})

it("uses a verified immutable database checkpoint when the stored PDF is damaged", async () => {
	const f = fixture()
	f.storage.getFile.mockResolvedValue(Buffer.from("%PDF-1.4 Corrupt"))
	jest.mocked(readCheckpoint).mockResolvedValue(pdf)
	await expect(f.service.export("test-admin", request())).resolves.toMatchObject({ capturedAt })
	expect(readCheckpoint).toHaveBeenCalledWith(expect.anything(), companyId, f.source)
})

it("withholds the download when the PDF cannot be verified or the audit event cannot be saved", async () => {
	const f = fixture()
	f.storage.getFile.mockResolvedValueOnce(Buffer.from("%PDF-1.4 Corrupt"))
	await expect(f.service.export("test-admin", request())).rejects.toMatchObject({ status: 409 })
	expect(recordWorkspaceAudit).not.toHaveBeenCalled()
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(new Error("database credentials omitted"))
	await expect(f.service.export("test-admin", request())).rejects.toMatchObject({
		status: 503,
		response: expect.objectContaining({ code: "TAXPAYER_EXPORT_UNAVAILABLE" }),
	})
})
