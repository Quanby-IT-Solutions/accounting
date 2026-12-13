import { usePersistedAccountingRecords } from "@/features/accounting-fmis/api/use-persisted-accounting-records"

export type PayrollRunRecord = {
	id: string
	referenceNo: string
	status: string
	payrollPeriod: string
	payFrequency?: string
	year?: string
	month?: string
	payPeriod?: string
	payrollType?: string
	employees?: string
	grossPayroll?: string
	deductions?: string
	netPayroll?: string
	payDate?: string
	notes?: string
	createdAt?: string
	updatedAt?: string
}

export { usePersistedAccountingRecords }
