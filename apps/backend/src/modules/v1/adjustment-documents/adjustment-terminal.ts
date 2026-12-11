import { and, asc, desc, eq } from "drizzle-orm"

import { branches, posTerminals } from "@repo/db/schema"

export type AdjustmentTerminalIdentity = {
	id: number
	code: string
	machineIdentificationNo: string
}

const terminalColumns = {
	id: posTerminals.id,
	code: posTerminals.terminalCode,
	machineIdentificationNo: posTerminals.machineIdentificationNo,
}

function usable(terminal: AdjustmentTerminalIdentity | null | undefined) {
	return Boolean(terminal?.code.trim() && terminal.machineIdentificationNo.trim())
}

/**
 * The invoice terminal wins. A sale issued without one uses the branch terminal,
 * then the company's head-office terminal. Callers pass those lists already
 * ordered: active terminals before inactive, head office before other branches.
 */
export function chooseAdjustmentTerminal(input: {
	invoiceTerminal: AdjustmentTerminalIdentity | null
	branchTerminals: readonly AdjustmentTerminalIdentity[]
	companyTerminals: readonly AdjustmentTerminalIdentity[]
}) {
	if (usable(input.invoiceTerminal)) return input.invoiceTerminal
	return input.branchTerminals.find(usable) ?? input.companyTerminals.find(usable) ?? null
}

export function storedAdjustmentTerminal(snapshot: unknown) {
	if (!snapshot || typeof snapshot !== "object") return null
	const terminal = (snapshot as Record<string, unknown>).terminal
	if (!terminal || typeof terminal !== "object") return null
	const record = terminal as Record<string, unknown>
	const code = typeof record.code === "string" ? record.code.trim() : ""
	const machineIdentificationNo =
		typeof record.machineIdentificationNo === "string" ? record.machineIdentificationNo.trim() : ""
	if (!code || !machineIdentificationNo) return null
	return { code, machineIdentificationNo }
}

/**
 * Reads the original invoice terminal, or the issuing terminal when the sale
 * has none. Does not write the adjustment document.
 */
export async function resolveAdjustmentTerminal(
	db: any,
	input: { companyId: string; branchId: number | null; terminalId: number | null }
): Promise<AdjustmentTerminalIdentity | null> {
	const invoiceTerminal =
		input.terminalId === null
			? null
			: await db
					.select(terminalColumns)
					.from(posTerminals)
					.innerJoin(branches, eq(branches.id, posTerminals.branchId))
					.where(
						and(eq(posTerminals.id, input.terminalId), eq(branches.companyId, input.companyId))
					)
					.limit(1)
					.then((rows: AdjustmentTerminalIdentity[]) => rows[0] ?? null)
	if (input.terminalId !== null) return invoiceTerminal

	const branchTerminals =
		input.branchId === null
			? []
			: await db
					.select(terminalColumns)
					.from(posTerminals)
					.innerJoin(branches, eq(branches.id, posTerminals.branchId))
					.where(
						and(eq(posTerminals.branchId, input.branchId), eq(branches.companyId, input.companyId))
					)
					.orderBy(desc(posTerminals.isActive), asc(posTerminals.id))
					.limit(20)
	if (branchTerminals.length > 0) {
		return chooseAdjustmentTerminal({
			invoiceTerminal: null,
			branchTerminals,
			companyTerminals: [],
		})
	}

	const companyTerminals = await db
		.select(terminalColumns)
		.from(posTerminals)
		.innerJoin(branches, eq(branches.id, posTerminals.branchId))
		.where(eq(branches.companyId, input.companyId))
		.orderBy(desc(branches.isHeadOffice), desc(posTerminals.isActive), asc(posTerminals.id))
		.limit(20)
	return chooseAdjustmentTerminal({ invoiceTerminal: null, branchTerminals: [], companyTerminals })
}
