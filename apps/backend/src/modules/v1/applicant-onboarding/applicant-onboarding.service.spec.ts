import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common"
import type { SQL } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"

import type { ApplicantDocument, ApplicantStatus } from "@repo/contracts/applicant-onboarding"
import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	companies,
	companyOnboardingProgress,
	companyWorkspaceMemberships,
	gamPageCollections,
	userPageAccess,
	users,
} from "@repo/db/schema"

import { assertPlatformAdministrator } from "@/common/security/actor-policy"

import type { S3Service } from "../../s3/s3.service"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"

jest.mock("@repo/contracts", () =>
	jest.requireActual("../../../../../../packages/contracts/src/app-routes")
)
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@/common/security/actor-policy", () => ({ assertPlatformAdministrator: jest.fn() }))
jest.mock("../../s3/s3.service", () => ({ S3Service: class {} }))

const ownerId = "62c93831-3dfb-4adc-a7bc-0415ca40fa58"
const reviewerId = "d73b1038-5c47-4411-b160-cc5eef4b21d9"
const documentId = "fea5a747-f47c-4c31-b363-eb739ad32842"
const secondDocumentId = "190a8336-2fd0-4d2d-bea8-4e9c14c4e38d"
const now = new Date("2026-12-12T05:00:00Z")
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
const registrationDocument = {
	id: documentId,
	kind: "bir-registration",
	name: "Form 2303.jpg",
	size: jpeg.length,
	mimeType: "image/jpeg",
} as const

const submittedApplication = {
	userId: ownerId,
	email: "owner@example.test",
	name: "Applicant",
	companyId: null,
	emailVerified: true,
	isSuspended: false,
	lockedAt: null,
	mustChangePassword: false,
	updatedAt: now,
	payload: {
		status: "submitted" as const,
		version: 3,
		details: {
			legalName: "Example Co",
			tin: "123-456-789",
			rdo: "44",
			address: "Example address",
			contactName: "Example Contact",
			phone: "09000000000",
			taxpayerSize: "small",
			system: "other",
		},
		documents: [
			registrationDocument,
			{ ...registrationDocument, id: secondDocumentId, kind: "representative-id" as const },
		],
		reviewNote: null,
		submittedAt: now.toISOString(),
		consentedAt: now.toISOString(),
	},
}

type StoredFixture = Omit<typeof submittedApplication, "payload"> & {
	payload: Omit<typeof submittedApplication.payload, "status" | "documents"> & {
		status: ApplicantStatus
		documents: ApplicantDocument[]
	}
}

const draftApplication: StoredFixture = {
	...submittedApplication,
	payload: { ...submittedApplication.payload, status: "draft", documents: [] },
}

function uploadFile(buffer: Buffer, mimetype: string): Express.Multer.File {
	return {
		originalname: "application-evidence",
		buffer,
		size: buffer.length,
		mimetype,
	} as Express.Multer.File
}

function fixture(duplicate = false) {
	const lookup = jest.fn((_query: SQL) => ({
		limit: jest.fn(async () => (duplicate ? [{ id: "existing-company" }] : [])),
	}))
	const inserts: Array<{ table: unknown; values: unknown }> = []
	const updates: Array<{ table: unknown; values: unknown }> = []
	const tx = {
		select: jest.fn(() => ({ from: jest.fn(() => ({ where: lookup })) })),
		execute: jest.fn(async (_query: SQL) => []),
		insert: jest.fn((table: unknown) => ({
			values: jest.fn((values: unknown) => {
				inserts.push({ table, values })
				return { onConflictDoNothing: jest.fn(async () => undefined) }
			}),
		})),
		update: jest.fn((table: unknown) => ({
			set: jest.fn((values: unknown) => {
				updates.push({ table, values })
				return { where: jest.fn(async () => undefined) }
			}),
		})),
	}
	const database = {
		...tx,
		transaction: jest.fn((operation: (transaction: typeof tx) => Promise<unknown>) =>
			operation(tx)
		),
	}
	jest
		.mocked(createDBClient)
		.mockReturnValue(database as unknown as ReturnType<typeof createDBClient>)
	const storage = {
		uploadBuffer: jest.fn<Promise<unknown>, Parameters<S3Service["uploadBuffer"]>>(),
		getFile: jest.fn<Promise<Buffer>, Parameters<S3Service["getFile"]>>(),
		deleteFile: jest.fn(),
	}
	const service = new ApplicantOnboardingService(storage as unknown as S3Service)
	const stored = jest
		.spyOn(
			service as unknown as {
				find(): Promise<StoredFixture | null>
			},
			"find"
		)
		.mockResolvedValue(submittedApplication)
	return { service, storage, stored, tx, inserts, updates, lookup }
}

const decision = { userId: ownerId, version: 3, decision: "approve" } as const

describe("applicant onboarding service", () => {
	beforeEach(() => {
		jest.resetAllMocks()
		jest.mocked(assertPlatformAdministrator).mockResolvedValue({
			id: reviewerId,
			name: "Reviewer",
			email: "reviewer@example.test",
			companyId: null,
			role: "super_administrator",
			isAdmin: true,
			isSuspended: false,
			lockedAt: null,
			mustChangePassword: false,
		})
	})

	it("does not read files for callers outside the application owner or staff allowlist", async () => {
		const { service, storage, stored } = fixture()
		jest.mocked(assertPlatformAdministrator).mockRejectedValue(new ForbiddenException())
		await expect(service.download("unrelated-account", ownerId, documentId)).rejects.toThrow(
			ForbiddenException
		)
		expect(stored).not.toHaveBeenCalled()
		expect(storage.getFile).not.toHaveBeenCalled()
	})

	it("derives the private download key from the owner and confirmed attachment", async () => {
		const { service, storage } = fixture()
		storage.getFile.mockResolvedValue(jpeg)
		await expect(service.download(ownerId, ownerId, documentId)).resolves.toEqual({
			bytes: jpeg,
			filename: "bir-registration.jpg",
		})
		expect(storage.getFile).toHaveBeenCalledWith(
			`applicant-onboarding/v1/${ownerId}/${documentId}.jpg`,
			5 * 1024 * 1024,
			expect.any(AbortSignal)
		)
		expect(assertPlatformAdministrator).not.toHaveBeenCalled()
	})

	it("does not read document bytes before the owner verifies their email", async () => {
		const { service, storage, stored } = fixture()
		stored.mockResolvedValue({ ...submittedApplication, emailVerified: false })
		await expect(service.download(ownerId, ownerId, documentId)).rejects.toThrow(ForbiddenException)
		expect(storage.getFile).not.toHaveBeenCalled()
	})

	it("rejects a PDF with active actions before writing to private storage", async () => {
		const { service, stored, storage } = fixture()
		stored.mockResolvedValue(draftApplication)
		const activePdf = uploadFile(Buffer.from("%PDF-1.7 /OpenAction"), "application/pdf")
		await expect(service.upload(ownerId, 3, "bir-registration", activePdf)).rejects.toThrow(
			BadRequestException
		)
		expect(storage.uploadBuffer).not.toHaveBeenCalled()
	})

	it("cleans up an immutable object if a different editor changed the draft during upload", async () => {
		const { service, stored, storage, updates } = fixture()
		const laterDraft = {
			...draftApplication,
			payload: { ...draftApplication.payload, version: 4 },
		}
		stored.mockResolvedValue(laterDraft).mockResolvedValueOnce(draftApplication)
		await expect(
			service.upload(ownerId, 3, "bir-registration", uploadFile(jpeg, "image/jpeg"))
		).rejects.toThrow(ConflictException)
		const key = storage.uploadBuffer.mock.calls[0]![1]
		expect(storage.deleteFile).toHaveBeenCalledWith(key)
		expect(updates).toEqual([])
	})

	it("keeps an attachment if a lost response still left it committed", async () => {
		const { service, stored, storage, tx } = fixture()
		tx.update.mockImplementationOnce(() => ({
			set: jest.fn((_values: unknown) => ({
				where: jest.fn(async (): Promise<undefined> => {
					throw new Error("Connection closed after commit")
				}),
			})),
		}))
		stored.mockResolvedValueOnce(draftApplication).mockResolvedValueOnce(draftApplication)
		stored.mockImplementationOnce(async () => {
			const key = storage.uploadBuffer.mock.calls[0]![1]
			const id = key.split("/").at(-1)!.split(".")[0]!
			return {
				...draftApplication,
				payload: {
					...draftApplication.payload,
					version: 4,
					documents: [{ ...registrationDocument, id }],
				},
			}
		})
		await expect(
			service.upload(ownerId, 3, "bir-registration", uploadFile(jpeg, "image/jpeg"))
		).rejects.toThrow("Connection closed after commit")
		expect(storage.deleteFile).not.toHaveBeenCalled()
	})

	it("rejects an existing company with the same base TIN before any provisioning", async () => {
		const { service, inserts, updates, lookup, tx } = fixture(true)
		await expect(service.decide(reviewerId, decision)).rejects.toThrow(ConflictException)
		const dialect = new PgDialect()
		const lookupSql = dialect.sqlToQuery(lookup.mock.calls[0]![0])
		const lockSql = dialect.sqlToQuery(tx.execute.mock.calls[0]![0])
		expect(lookupSql.sql).toContain("left(regexp_replace")
		expect(lookupSql.sql).toContain("9)")
		expect(lookupSql.params).toEqual(["123456789"])
		expect(lockSql.params).toEqual(["client-tin:123456789"])
		expect(inserts).toEqual([])
		expect(updates).toEqual([])
	})

	it("updates applicant state, grants and creates a standalone workspace on approval only", async () => {
		const { service, inserts, updates } = fixture()
		await expect(service.decide(reviewerId, { ...decision, version: 2 })).rejects.toThrow(
			ConflictException
		)
		expect(inserts).toEqual([])
		expect(updates).toEqual([])

		const approved = await service.decide(reviewerId, decision)
		expect(approved.status).toBe("approved")
		expect(approved.version).toBe(4)
		expect(approved.companyId).toEqual(expect.any(String))
		expect(inserts.map(entry => entry.table)).toEqual([
			companies,
			companyOnboardingProgress,
			companyWorkspaceMemberships,
			userPageAccess,
			auditLogs,
		])
		expect(inserts[0]?.values).toMatchObject({
			id: approved.companyId,
			tin: "123456789",
			status: "draft",
		})
		expect(inserts[2]?.values).toMatchObject({
			companyId: approved.companyId,
			userId: ownerId,
			grantedByUserId: reviewerId,
			role: "administrator",
		})
		expect(updates[0]).toMatchObject({
			table: users,
			values: { companyId: approved.companyId, isAdmin: true, role: "super_administrator" },
		})
		expect(updates[1]).toMatchObject({
			table: gamPageCollections,
			values: { payload: { status: "approved", version: 4 } },
		})
	})
})
