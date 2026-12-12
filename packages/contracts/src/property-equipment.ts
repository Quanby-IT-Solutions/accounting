import { z } from "zod"

const text = z.string().trim().min(1).max(160)
const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/)
const account = z.string().trim().min(1).max(80)
const journalId = z.number().int().positive()
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)

const assetInput = z
	.object({
		assetNo: text,
		name: text,
		acquiredOn: z.iso.date(),
		acquisitionReference: text,
		acquisitionJournalEntryId: journalId.optional(),
		cost: amount,
		residual: amount,
		lifeMonths: z.number().int().min(1).max(600),
		location: text,
		custodian: text,
		assetAccount: account,
		accumulatedAccount: account,
		expenseAccount: account,
	})
	.strict()

const identified = { id: z.uuid() }
const transfer = { date: z.iso.date(), reference: text, location: text, custodian: text }
const disposal = {
	date: z.iso.date(),
	reference: text,
	proceeds: amount,
	method: z.enum(["Sale", "Write-off", "Donation"]),
}
const event = { operationId: z.uuid(), date: z.iso.date(), reference: text }
const assetEvent = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("transfer"),
		...event,
		fromLocation: text,
		fromCustodian: text,
		location: text,
		custodian: text,
	}),
	z.object({
		kind: z.literal("depreciation"),
		...event,
		period,
		amount,
		journalEntryId: journalId,
	}),
	z.object({
		kind: z.literal("disposal"),
		...event,
		...disposal,
		bookValue: amount,
		journalEntryId: journalId,
	}),
])
const assetSchema = assetInput.extend({ ...identified, events: z.array(assetEvent) })
export const propertyEquipmentSchema = z.object({ assets: z.array(assetSchema) })
export const propertyEquipmentCommandSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("register"), ...identified, asset: assetInput }).strict(),
	z
		.object({ action: z.literal("transfer"), ...identified, operationId: z.uuid(), ...transfer })
		.strict(),
	z.object({ action: z.literal("depreciate"), ...identified, period }).strict(),
	z
		.object({
			action: z.literal("dispose"),
			...identified,
			operationId: z.uuid(),
			...disposal,
			cashAccount: account.optional(),
			gainAccount: account.optional(),
			lossAccount: account.optional(),
		})
		.strict(),
])

export type PropertyEquipmentWorkspace = z.infer<typeof propertyEquipmentSchema>
export type PropertyEquipmentCommand = z.infer<typeof propertyEquipmentCommandSchema>
export type PropertyEquipmentAsset = z.infer<typeof assetSchema>
export type PropertyEquipmentEvent = z.infer<typeof assetEvent>

export function ppeCents(value: string) {
	const [whole = "0", fraction = ""] = value.split(".")
	return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))
}

export function ppeMoney(cents: bigint) {
	return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`
}

export function ppeDepreciationSchedule(asset: PropertyEquipmentAsset) {
	const [year, month] = asset.acquiredOn.slice(0, 7).split("-").map(Number) as [number, number]
	const cost = ppeCents(asset.cost)
	const depreciable = cost - ppeCents(asset.residual)
	const life = BigInt(asset.lifeMonths)
	const posted = new Map(
		asset.events.flatMap(event => (event.kind === "depreciation" ? [[event.period, event]] : []))
	)
	const disposedOn = asset.events.find(event => event.kind === "disposal")?.date
	return Array.from({ length: asset.lifeMonths }, (_, index) => {
		const periods = BigInt(index)
		const previous = (depreciable * periods + life / 2n) / life
		const accumulated = (depreciable * (periods + 1n) + life / 2n) / life
		const date = new Date(Date.UTC(year, month + index + 1, 0)).toISOString().slice(0, 10)
		const monthKey = date.slice(0, 7)
		return {
			date,
			period: monthKey,
			amount: ppeMoney(accumulated - previous),
			accumulated: ppeMoney(accumulated),
			bookValue: ppeMoney(cost - accumulated),
			posted: posted.get(monthKey),
		}
	}).filter(row => !disposedOn || row.date <= disposedOn)
}
