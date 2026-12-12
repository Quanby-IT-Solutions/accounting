import { z } from "zod"

export const payrollDeductions = {
	gsis: "GSIS",
	sss: "SSS",
	philhealth: "PhilHealth",
	pagibig: "Pag-IBIG",
	withholding: "Withholding tax",
} as const

const deduction = z.enum(
	Object.keys(payrollDeductions) as [PayrollDeduction, ...PayrollDeduction[]]
)
export type PayrollDeduction = keyof typeof payrollDeductions

const money = z
	.string()
	.regex(/^\d{1,11}(?:\.\d{1,2})?$/, "Enter a nonnegative amount with up to two decimals.")
const accountCode = z.string().trim().min(1).max(80)
const reference = z.string().trim().min(1).max(100)
const employeeInput = z
	.object({
		employeeNo: z.string().trim().min(1).max(40),
		name: z.string().trim().min(1).max(160),
		position: z.string().trim().max(100),
		defaultBasicPay: money,
		active: z.boolean(),
	})
	.strict()

const capturedDeduction = z.object({ kind: deduction, amount: money }).strict()
const runInput = z
	.object({
		periodStart: z.iso.date(),
		periodEnd: z.iso.date(),
		postingDate: z.iso.date(),
		expenseAccount: accountCode,
		payableAccount: accountCode,
		deductionAccounts: z.partialRecord(deduction, accountCode),
		items: z
			.array(
				z
					.object({
						employeeId: z.uuid(),
						basicPay: money,
						otherPay: money,
						deductions: z.array(capturedDeduction).max(5),
					})
					.strict()
			)
			.min(1)
			.max(500),
	})
	.strict()

const settlement = z.object({
	date: z.iso.date(),
	reference,
	cashAccount: accountCode,
})
const savedSettlement = settlement.extend({ journalEntryId: z.number().int().positive() })

export const payrollCommandSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("employee"), id: z.uuid(), employee: employeeInput }).strict(),
	z.object({ action: z.literal("prepare"), id: z.uuid(), run: runInput }).strict(),
	z.object({ action: z.literal("approve"), id: z.uuid() }).strict(),
	z.object({ action: z.literal("post"), id: z.uuid() }).strict(),
	z.object({ action: z.literal("pay"), id: z.uuid(), settlement: settlement.strict() }).strict(),
	z
		.object({
			action: z.literal("remit"),
			id: z.uuid(),
			kind: deduction,
			settlement: settlement.strict(),
		})
		.strict(),
])

export const payrollWorkspaceSchema = z.object({
	employees: z.array(employeeInput.extend({ id: z.uuid() })),
	runs: z.array(
		runInput.extend({
			id: z.uuid(),
			reference: reference,
			status: z.enum(["Draft", "Approved", "Posted"]),
			createdBy: z.string(),
			approvedBy: z.string().optional(),
			journalEntryId: z.number().int().positive().optional(),
			gross: money,
			net: money,
			deductionTotals: z.partialRecord(deduction, money),
			items: z.array(runInput.shape.items.element.extend({ employeeName: z.string() })),
			payment: savedSettlement.optional(),
			remittances: z.partialRecord(deduction, savedSettlement),
		})
	),
})

export type PayrollCommand = z.infer<typeof payrollCommandSchema>
export type PayrollWorkspace = z.infer<typeof payrollWorkspaceSchema>
export type PayrollRun = PayrollWorkspace["runs"][number]
