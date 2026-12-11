import { ServiceUnavailableException } from "@nestjs/common"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { describeApiError } from "@/common/security/api-error"
import { publicHttpErrorDetails } from "@/common/security/http-error-details"

import { ArchiveAccessService } from "./archive-access.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/audit/record-workspace-audit", () => ({ recordWorkspaceAudit: jest.fn() }))
jest.mock("@/common/security/page-access", () => ({ assertActionPageAccess: jest.fn() }))

const scope = {
	companyId: "company-a",
	branchId: 2,
	invoiceId: 15,
	paymentId: null,
	actor: {
		id: "actor",
		companyId: "company-a",
		name: "Example",
		email: "example@example.test",
		role: "accountant",
		isAdmin: false,
		isSuspended: false,
		lockedAt: null,
		mustChangePassword: false,
	},
} satisfies Parameters<ArchiveAccessService["recordArchiveLookup"]>[0]

it("reports a read-only audit failure without exposing its query or serving the archive", async () => {
	const databaseError = Object.assign(new Error("Sensitive database detail"), { code: "25006" })
	const wrapped = new Error("Sensitive SQL text", { cause: databaseError })
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(wrapped)

	const result = new ArchiveAccessService().recordArchiveLookup(scope, 1)
	await expect(result).rejects.toBeInstanceOf(ServiceUnavailableException)
	const error: unknown = await result.catch((cause: unknown) => cause)

	expect(describeApiError(error)).toEqual({
		status: 503,
		code: "SERVICE_UNAVAILABLE",
		message: "The server is read-only and cannot record the required document audit.",
	})
	expect(publicHttpErrorDetails(error)).toEqual({ code: "DOCUMENT_AUDIT_READ_ONLY" })
})

it("retains the generic failure when an audit error only mentions the SQLSTATE in its message", async () => {
	const errorWithCycle = { message: "Unrelated audit outage with diagnostic text 25006", cause: {} }
	errorWithCycle.cause = errorWithCycle
	jest.mocked(recordWorkspaceAudit).mockRejectedValueOnce(errorWithCycle)

	const result = new ArchiveAccessService().recordArchiveLookup(scope, 1)
	await expect(result).rejects.toThrow("The requested document could not be audited. Try again.")
	const error: unknown = await result.catch((cause: unknown) => cause)
	expect(publicHttpErrorDetails(error)).toBeUndefined()
})
