import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { and, eq, inArray } from "drizzle-orm"

import {
	payrollDeductions,
	payrollWorkspaceSchema,
	type PayrollCommand,
	type PayrollDeduction,
	type PayrollRun,
	type PayrollWorkspace,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { chartOfAccounts, gamPageCollections } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import {
	CanonicalPostingService,
	type CanonicalJournalLine,
} from "../accounting-engine/canonical-posting.service"
import {
	recordedMoneyCents as cents,
	formatMoneyCents as money,
} from "../payments/effective-invoice-amount"

const collectionKey = "cas:payroll"
const emptyWorkspace = (): PayrollWorkspace => ({ employees: [], runs: [] })
type DbTransaction = Parameters<Parameters<ReturnType<typeof createDBClient>["transaction"]>[0]>[0]
type AccountType = typeof chartOfAccounts.$inferSelect.accountType
type AccountRequirement = [code: string, type: AccountType]
type Prepare = Extract<PayrollCommand, { action: "prepare" }>
type Settle = Extract<PayrollCommand, { action: "pay" | "remit" }>

function readPayload(payload: unknown): PayrollWorkspace {
	const parsed = payrollWorkspaceSchema.safeParse(payload)
	if (!parsed.success)
		throw new ServiceUnavailableException("Saved payroll records could not be read.")
	return parsed.data
}

function scoped(companyId: string) {
	return and(
		eq(gamPageCollections.moduleKey, collectionKey),
		eq(gamPageCollections.collectionKey, companyId)
	)
}

function deductionEntries(run: PayrollRun) {
	return Object.entries(run.deductionTotals) as Array<[PayrollDeduction, string]>
}

@Injectable()
export class PayrollService {
	private readonly db = createDBClient()
	constructor(private readonly canonical: CanonicalPostingService) {}

	private async actor(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor) || (!actor.isAdmin && actor.branchId != null))
			throw new ForbiddenException("Company-wide payroll accounting access is required.")
		return actor
	}

	async get(actorId: string) {
		const actor = await this.actor(actorId)
		const [row] = await this.db
			.select()
			.from(gamPageCollections)
			.where(scoped(actor.companyId))
			.limit(1)
		return row ? readPayload(row.payload) : emptyWorkspace()
	}

	async change(command: PayrollCommand, actorId: string) {
		const actor = await this.actor(actorId)
		return this.db.transaction(async tx => {
			await tx
				.insert(gamPageCollections)
				.values({
					moduleKey: collectionKey,
					collectionKey: actor.companyId,
					payload: emptyWorkspace(),
					updatedBy: actor.id,
				})
				.onConflictDoNothing()
			const [row] = await tx
				.select()
				.from(gamPageCollections)
				.where(scoped(actor.companyId))
				.for("update")
			const state = readPayload(row?.payload)
			let reference: string
			let journalEntryId: number | undefined
			if (command.action === "employee") {
				const employee = {
					...command.employee,
					id: command.id,
					defaultBasicPay: money(cents(command.employee.defaultBasicPay)),
				}
				if (
					state.employees.some(
						existing =>
							existing.id !== employee.id &&
							existing.employeeNo.toUpperCase() === employee.employeeNo.toUpperCase()
					)
				)
					throw new ConflictException("This employee number is already in use.")
				state.employees = [
					...state.employees.filter(existing => existing.id !== employee.id),
					employee,
				]
				reference = employee.employeeNo
			} else if (command.action === "prepare") {
				if (state.runs.some(run => run.id === command.id)) return state
				const run = await this.prepare(tx, actor.companyId, actor.id, state, command)
				state.runs.unshift(run)
				reference = run.reference
			} else {
				const run = state.runs.find(run => run.id === command.id)
				if (!run) throw new NotFoundException("Payroll run was not found.")
				reference = run.reference
				if (command.action === "approve") {
					if (run.status !== "Draft") return state
					if (run.createdBy === actor.id)
						throw new ForbiddenException(
							"A different accounting user must approve this payroll run."
						)
					run.status = "Approved"
					run.approvedBy = actor.id
				} else if (command.action === "post") {
					if (run.status === "Posted") return state
					if (run.status !== "Approved" || !run.approvedBy)
						throw new ConflictException("Approve this payroll run before posting.")
					await this.validateAccounts(tx, actor.companyId, this.postingAccounts(run))
					const lines: CanonicalJournalLine[] = [
						{ accountCode: run.expenseAccount, debit: run.gross, credit: "0" },
						...deductionEntries(run).map(([kind, amount]) => ({
							accountCode: run.deductionAccounts[kind],
							debit: "0",
							credit: amount,
							memo: payrollDeductions[kind],
						})),
					]
					if (cents(run.net) > 0n)
						lines.push({ accountCode: run.payableAccount, debit: "0", credit: run.net })
					journalEntryId = await this.post(
						tx,
						actor.companyId,
						actor.id,
						run,
						"payroll-accrual",
						run.postingDate,
						run.reference,
						lines
					)
					run.journalEntryId = journalEntryId
					run.status = "Posted"
				} else {
					journalEntryId = await this.settle(tx, actor.companyId, actor.id, run, command)
					if (!journalEntryId) return state
				}
			}
			await tx
				.update(gamPageCollections)
				.set({ payload: state, updatedBy: actor.id, updatedAt: new Date() })
				.where(scoped(actor.companyId))
			await recordWorkspaceAudit(tx, {
				companyId: actor.companyId,
				userId: actor.id,
				userName: actor.name,
				action: journalEntryId ? "post" : command.action === "prepare" ? "create" : "update",
				module: "payroll",
				entityName: command.action === "employee" ? "Employee" : "Payroll run",
				entityId: command.id,
				reference,
				activity: `Payroll ${command.action} ${reference}.`,
				newValues: journalEntryId ? { journalEntryId } : null,
			})
			return state
		})
	}

	private async prepare(
		tx: DbTransaction,
		companyId: string,
		actorId: string,
		state: PayrollWorkspace,
		command: Prepare
	): Promise<PayrollRun> {
		const input = command.run
		if (input.periodStart > input.periodEnd || input.postingDate < input.periodEnd)
			throw new BadRequestException(
				"The posting date must be on or after the end of the payroll period."
			)
		const active = new Map(
			state.employees.filter(employee => employee.active).map(employee => [employee.id, employee])
		)
		const seen = new Set<string>()
		const totals = new Map<PayrollDeduction, bigint>()
		let gross = 0n
		let net = 0n
		const items = input.items.map(item => {
			const employee = active.get(item.employeeId)
			if (!employee || seen.has(item.employeeId))
				throw new BadRequestException("Choose each active employee once per run.")
			seen.add(item.employeeId)
			const earnings = cents(item.basicPay) + cents(item.otherPay)
			const itemKinds = new Set<PayrollDeduction>()
			let withheld = 0n
			for (const deduction of item.deductions) {
				if (itemKinds.has(deduction.kind))
					throw new BadRequestException("Enter each deduction once per employee.")
				itemKinds.add(deduction.kind)
				const amount = cents(deduction.amount)
				if (!amount) continue
				withheld += amount
				totals.set(deduction.kind, (totals.get(deduction.kind) ?? 0n) + amount)
			}
			if (
				itemKinds.has("gsis") &&
				itemKinds.has("sss") &&
				item.deductions.filter(
					deduction => ["gsis", "sss"].includes(deduction.kind) && cents(deduction.amount) > 0n
				).length > 1
			)
				throw new BadRequestException("Choose GSIS or SSS for an employee's payroll item.")
			if (earnings <= 0n || withheld > earnings)
				throw new BadRequestException("Employee earnings must be positive and cover deductions.")
			gross += earnings
			net += earnings - withheld
			return { ...item, employeeName: employee.name }
		})
		if (
			state.runs.some(
				run =>
					run.periodStart === input.periodStart &&
					run.periodEnd === input.periodEnd &&
					run.items.some(item => seen.has(item.employeeId))
			)
		)
			throw new ConflictException("An employee is already included in this pay period.")
		const run: PayrollRun = {
			...input,
			id: command.id,
			reference: `PAY-${input.periodEnd.replaceAll("-", "")}-${command.id.slice(0, 8).toUpperCase()}`,
			createdBy: actorId,
			status: "Draft",
			items,
			gross: money(gross),
			net: money(net),
			deductionTotals: Object.fromEntries(
				[...totals].map(([kind, amount]) => [kind, money(amount)])
			),
			remittances: {},
		}
		if (!payrollWorkspaceSchema.shape.runs.element.safeParse(run).success)
			throw new BadRequestException("Payroll totals exceed the supported amount.")
		await this.validateAccounts(tx, companyId, this.postingAccounts(run))
		return run
	}

	private postingAccounts(run: PayrollRun): AccountRequirement[] {
		return [
			[run.expenseAccount, "expense"],
			[run.payableAccount, "liability"],
			...deductionEntries(run).map(([kind]): AccountRequirement => {
				const code = run.deductionAccounts[kind]
				if (!code)
					throw new BadRequestException(`Select a payable account for ${payrollDeductions[kind]}.`)
				return [code, "liability"]
			}),
		]
	}

	private async validateAccounts(
		tx: DbTransaction,
		companyId: string,
		requirements: AccountRequirement[]
	) {
		const rows = await tx
			.select({
				code: chartOfAccounts.accountCode,
				type: chartOfAccounts.accountType,
			})
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true),
					inArray(
						chartOfAccounts.accountCode,
						requirements.map(([code]) => code)
					)
				)
			)
		const catalog = new Map(rows.map(row => [row.code, row.type]))
		for (const [code, type] of requirements) {
			if (catalog.get(code) !== type)
				throw new BadRequestException(`Select an active posting ${type} account for ${code}.`)
		}
	}

	private async settle(
		tx: DbTransaction,
		companyId: string,
		actorId: string,
		run: PayrollRun,
		command: Settle
	) {
		if (run.status !== "Posted")
			throw new ConflictException("Post the payroll run before recording a payment or remittance.")
		const kind = command.action === "remit" ? command.kind : null
		const existing = kind ? run.remittances[kind] : run.payment
		if (existing) {
			if (
				existing.reference === command.settlement.reference &&
				existing.date === command.settlement.date &&
				existing.cashAccount === command.settlement.cashAccount
			)
				return undefined
			throw new ConflictException("This payroll liability has already been settled.")
		}
		const amount = kind ? run.deductionTotals[kind] : run.net
		const liability = kind ? run.deductionAccounts[kind] : run.payableAccount
		if (!amount || !liability || cents(amount) <= 0n)
			throw new BadRequestException("No outstanding payroll liability exists for this settlement.")
		if (command.settlement.date < run.postingDate)
			throw new BadRequestException("Settlement cannot precede the payroll posting date.")
		await this.validateAccounts(tx, companyId, [
			[liability, "liability"],
			[command.settlement.cashAccount, "asset"],
		])
		const journalEntryId = await this.post(
			tx,
			companyId,
			actorId,
			run,
			kind ? `payroll-remittance-${kind}` : "payroll-payment",
			command.settlement.date,
			command.settlement.reference,
			[
				{ accountCode: liability, debit: amount, credit: "0" },
				{ accountCode: command.settlement.cashAccount, debit: "0", credit: amount },
			]
		)
		const evidence = { ...command.settlement, journalEntryId }
		if (kind) run.remittances[kind] = evidence
		else run.payment = evidence
		return journalEntryId
	}

	private async post(
		tx: DbTransaction,
		companyId: string,
		actorId: string,
		run: PayrollRun,
		type: string,
		date: string,
		reference: string,
		lines: CanonicalJournalLine[]
	) {
		const result = await this.canonical.postWithinTransaction(tx, {
			companyId,
			postedById: actorId,
			entryDate: parsePhilippineBusinessDate(date),
			sourceModule: "payroll",
			sourceDocumentType: type,
			sourceDocumentId: run.id,
			sourceReference: reference,
			description: `${type.replaceAll("-", " ")} ${run.reference}`,
			lines,
		})
		return result.journalEntryId
	}
}
