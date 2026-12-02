import { ConflictException } from "@nestjs/common"

export const PAPER_RECOVERY_GATE_MESSAGE =
	"Manual paper invoice recovery is gated until the paper-original linkage, financial posting and tax recovery policy is approved. Keep the original paper invoice and its records for review."

export const OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE =
	"Offline final invoice issuance is gated until the authorized offline issuance and recovery policy is approved. Save an unissued draft and issue it online."

/** No environment or request flag can supply the missing recovery-policy decision. */
export function assertPaperInvoiceRecoveryAllowed(): never {
	throw new ConflictException(PAPER_RECOVERY_GATE_MESSAGE)
}

/** Reserved/offline numbers must not become final invoices while their policy is unresolved. */
export function assertOfflineFinalIssuanceAllowed(): never {
	throw new ConflictException(OFFLINE_FINAL_ISSUANCE_GATE_MESSAGE)
}
