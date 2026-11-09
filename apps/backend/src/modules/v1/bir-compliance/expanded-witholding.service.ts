
import {
    BadRequestException,
    Injectable,
} from "@nestjs/common"

import { createDBClient } from "@repo/db/client"
import {
    apSupplierInvoices,
    ewtReturns,
    ewtReturnDetails,
    suppliers,
} from "@repo/db/schema"
import {
    and,
    eq,
    gte,
    lte,
    inArray,
    desc,
} from "drizzle-orm"
import {ExpandedWithholdingTaxRow, findWithholdingAtc} from "@repo/contracts/src/expanding-withholding-tax"
import { requireCompanyActor } from "@/common/security/actor-policy"

type EwtFormType = "0619E" | "1601EQ" | "1604E"

export type EwtPreviewInput = {
    formType: EwtFormType
    taxableYear: number
    taxablePeriod: string
}

type PeriodRange = {
    startDate: Date
    endDate: Date
}

type EligibleInvoice = {
    id: number
    supplierId: number | null
    invoiceNo: string
    invoiceDate: Date
    atc: string | null
    grossAmount: string
}

type AtcRecord = {
    atc: string
    description: string | null
    taxRate: number | string
}

type EwtDetail = {
    invoiceId: number
    supplierId: number | null
    invoiceNo: string
    invoiceDate: string
    atc: string
    atcDescription: string | null
    incomeAmount: number
    taxRate: number
    taxWithheld: number
}

@Injectable()
export class EwtService {
    private readonly db = createDBClient()

    /**
     * Main preview entry point.
     */
    async preview(input: EwtPreviewInput, companyId: string) {
        this.validateInput(input)

        switch (input.formType) {
            case "0619E":
                return this.preview0619E(input, companyId)

            case "1601EQ":
                return this.preview1601EQ(input, companyId)

            case "1604E":
                return this.preview1604E(input, companyId)

            default:
                throw new BadRequestException("Unsupported EWT form")
        }
    }


    // AMENDED LOGIC









    // PREVIEW FORMS
    async preview0619E(
        input: EwtPreviewInput,
        actorId: string,
    ) {
        // Resolve the authorized company context for this user
        const actor = await requireCompanyActor(actorId)
        const companyId = actor.companyId

        const period = this.getPeriodRange(
            input.taxableYear,
            input.taxablePeriod,
            "0619E",
        )

        const [existingReturn] = await this.db
            .select()
            .from(ewtReturns)
            .where(
                and(
                    eq(ewtReturns.companyId, companyId),
                    eq(ewtReturns.formType, "0619E"),
                    eq(ewtReturns.taxableYear, input.taxableYear),
                    eq(ewtReturns.taxablePeriod, input.taxablePeriod),
                ),
            )
            .orderBy(desc(ewtReturns.createdAt))
            .limit(1)

        const invoices = await this.getEligibleInvoices(
            companyId,
            period,
        )

        const details = await this.calculateWithholding(invoices)
        const summary = this.calculateTotals(details)

        const isAmended = !!existingReturn
        const totalTaxWithheld = summary.totalTaxWithheld
        const taxPaidPreviously = existingReturn ? Number(existingReturn.totalTaxWithheld) : 0
        const netTaxDue = totalTaxWithheld - taxPaidPreviously

        return {
            formType: "0619E" as const,
            taxableYear: input.taxableYear,
            taxablePeriod: input.taxablePeriod,
            periodStart: period.startDate,
            periodEnd: period.endDate,
            isAmended,
            previousFiling: existingReturn ? {
                formId: existingReturn.id,
                taxPaidPreviously,
            } : null,
            details,
            summary: {
                ...summary,
                line14_totalTaxWithheld: totalTaxWithheld,
                line15_taxPaidPreviously: taxPaidPreviously,
                line16_netTaxDue: netTaxDue,
            },
            warnings: this.getWarnings(invoices, details),
        }
    }
    async preview1601EQ(
        input: EwtPreviewInput,
        companyId: string,
    ) {
        const period = this.getPeriodRange(
            input.taxableYear,
            input.taxablePeriod,
            "1601EQ",
        )

        const invoices = await this.getEligibleInvoices(
            companyId,
            period,
        )

        const details = await this.calculateWithholding(invoices)

        return {
            formType: "1601EQ",
            taxableYear: input.taxableYear,
            taxablePeriod: input.taxablePeriod,
            periodStart: period.startDate,
            periodEnd: period.endDate,
            details,
            summary: this.calculateTotals(details),
            warnings: this.getWarnings(invoices, details),
        }
    }
    async preview1604E(
        input: EwtPreviewInput,
        companyId: string,
    ) {
        const period = this.getPeriodRange(
            input.taxableYear,
            input.taxablePeriod,
            "1604E",
        )

        const invoices = await this.getEligibleInvoices(
            companyId,
            period,
        )

        const details = await this.calculateWithholding(invoices)

        return {
            formType: "1604E",
            taxableYear: input.taxableYear,
            taxablePeriod: input.taxablePeriod,
            periodStart: period.startDate,
            periodEnd: period.endDate,
            payees: this.groupByPayee(details),
            summary: this.calculateTotals(details),
            warnings: this.getWarnings(invoices, details),
        }
    }





   






    private getPeriodRange(
        year: number,
        taxablePeriod: string,
        formType: EwtFormType,
    ): PeriodRange {
        let startMonth: number
        let endMonth: number

        switch (formType) {
            case "0619E": {
                if (!/^(0[1-9]|1[0-2])$/.test(taxablePeriod)) {
                    throw new BadRequestException(
                        "Invalid monthly taxable period. Expected 01-12.",
                    )
                }

                startMonth = Number(taxablePeriod) - 1
                endMonth = startMonth + 1
                break
            }

            case "1601EQ": {
                const match = /^Q([1-4])$/.exec(taxablePeriod)

                if (!match) {
                    throw new BadRequestException(
                        "Invalid quarterly taxable period. Expected Q1-Q4.",
                    )
                }

                startMonth = (Number(match[1]) - 1) * 3
                endMonth = startMonth + 3
                break
            }

            case "1604E": {
                if (taxablePeriod !== "ANNUAL") {
                    throw new BadRequestException(
                        "Invalid annual taxable period. Expected ANNUAL.",
                    )
                }

                startMonth = 0
                endMonth = 12
                break
            }

            default:
                throw new BadRequestException("Unsupported EWT form")
        }

        return {
            startDate: new Date(year, startMonth, 1),
            endDate: new Date(
                year,
                endMonth,
                0,
                23,
                59,
                59,
                999,
            ),
        }
    }

    /**
     * Retrieves purchase invoices belonging to the company
     * and falling within the requested period.
     */
    private async getEligibleInvoices(
        companyId: string,
        period: PeriodRange,
    ): Promise<EligibleInvoice[]> {
        return this.db
            .select({
                id: apSupplierInvoices.id,
                supplierId: apSupplierInvoices.supplierId,
                invoiceNo: apSupplierInvoices.invoiceNo,
                invoiceDate: apSupplierInvoices.invoiceDate,
                atc: apSupplierInvoices.atc,
                grossAmount: apSupplierInvoices.grossAmount,
            })
            .from(apSupplierInvoices)
            .where(
                and(
                    eq(apSupplierInvoices.companyId, companyId),
                    gte(apSupplierInvoices.invoiceDate, period.startDate),
                    lte(apSupplierInvoices.invoiceDate, period.endDate),
                ),
            )
    }

    

    // ATC Calculation logic
    private async calculateWithholding(
        invoices: EligibleInvoice[],
    ): Promise<EwtDetail[]> {
        if (!invoices.length) return []

        const details: EwtDetail[] = []

        for (const invoice of invoices) {
            const atc = invoice.atc?.trim().toUpperCase()

            if (!atc) continue

            const atcRecord = findWithholdingAtc(atc)

            if (!atcRecord) continue

            const incomeAmount = this.toAmount(invoice.grossAmount)
            const taxRate = this.toRate(atcRecord.taxRate)

            details.push({
                invoiceId: invoice.id,
                supplierId: invoice.supplierId,
                invoiceNo: invoice.invoiceNo,
                invoiceDate: this.formatDate(invoice.invoiceDate),
                atc,
                atcDescription: atcRecord.natureOfPayment,
                incomeAmount,
                taxRate,
                taxWithheld: this.roundAmount(
                    incomeAmount * taxRate,
                ),
            })
        }

        return details
    }




    /**
     * Groups annual EWT details by supplier/payee.
     */
    private groupByPayee(details: EwtDetail[]) {
        const grouped = new Map<string, {
            supplierId: number | null
            totalIncome: number
            totalTaxWithheld: number
            details: EwtDetail[]
        }>()

        for (const detail of details) {
            const key = detail.supplierId !== null
                ? String(detail.supplierId)
                : `unknown:${detail.invoiceId}`

            const existing = grouped.get(key)

            if (existing) {
                existing.totalIncome += detail.incomeAmount
                existing.totalTaxWithheld += detail.taxWithheld
                existing.details.push(detail)
            } else {
                grouped.set(key, {
                    supplierId: detail.supplierId,
                    totalIncome: detail.incomeAmount,
                    totalTaxWithheld: detail.taxWithheld,
                    details: [detail],
                })
            }
        }

        return Array.from(grouped.values()).map((payee) => ({
            ...payee,
            totalIncome: this.roundAmount(payee.totalIncome),
            totalTaxWithheld: this.roundAmount(
                payee.totalTaxWithheld,
            ),
        }))
    }

    /**
     * Calculates overall income and withholding totals.
     */
    private calculateTotals(details: EwtDetail[]) {
        const totalIncome = details.reduce(
            (sum, detail) => sum + detail.incomeAmount,
            0,
        )

        const totalTaxWithheld = details.reduce(
            (sum, detail) => sum + detail.taxWithheld,
            0,
        )

        const grouped = new Map<string, {
            atc: string
            description: string | null
            taxRate: number
            incomeAmount: number
            taxWithheld: number
            invoiceCount: number
        }>()

        for (const detail of details) {
            const existing = grouped.get(detail.atc)

            if (existing) {
                existing.incomeAmount += detail.incomeAmount
                existing.taxWithheld += detail.taxWithheld
                existing.invoiceCount++
            } else {
                grouped.set(detail.atc, {
                    atc: detail.atc,
                    description: detail.atcDescription,
                    taxRate: detail.taxRate,
                    incomeAmount: detail.incomeAmount,
                    taxWithheld: detail.taxWithheld,
                    invoiceCount: 1,
                })
            }
        }

        return {
            totalInvoices: details.length,
            totalIncome: this.roundAmount(totalIncome),
            totalTaxWithheld: this.roundAmount(totalTaxWithheld),
            atcBreakdown: Array.from(grouped.values()).map((group) => ({
                ...group,
                incomeAmount: this.roundAmount(group.incomeAmount),
                taxWithheld: this.roundAmount(group.taxWithheld),
            })),
        }
    }

    /**
     * Identifies invoices that weren't included in calculations.
     */
    private getWarnings(
        invoices: EligibleInvoice[],
        details: EwtDetail[],
    ) {
        const calculatedIds = new Set(
            details.map((detail) => detail.invoiceId),
        )

        return invoices
            .filter((invoice) => !calculatedIds.has(invoice.id))
            .map((invoice) => ({
                invoiceId: invoice.id,
                invoiceNo: invoice.invoiceNo,
                atc: invoice.atc,
                reason: !invoice.atc
                    ? "Missing ATC code"
                    : "ATC code not found in reference table",
            }))
    }

    private validateInput(input: EwtPreviewInput) {
        if (
            !Number.isInteger(input.taxableYear) ||
            input.taxableYear < 2000
        ) {
            throw new BadRequestException("Invalid taxable year")
        }
    }

    private toAmount(value: number | string): number {
        const amount = Number(value)

        if (!Number.isFinite(amount) || amount < 0) {
            throw new BadRequestException("Invalid invoice amount")
        }

        return this.roundAmount(amount)
    }

    private toRate(value: number | string): number {
        const rate = Number(value)

        if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
            throw new BadRequestException("Invalid ATC tax rate")
        }

        return rate
    }

    private roundAmount(value: number): number {
        return Math.round(
            (value + Number.EPSILON) * 100,
        ) / 100
    }

    private formatDate(value: Date): string {
        return value.toISOString().slice(0, 10)
    }
}
