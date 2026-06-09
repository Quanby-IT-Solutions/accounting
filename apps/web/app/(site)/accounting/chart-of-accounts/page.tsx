import { notFound } from "next/navigation"

import { AccountingModuleWorkbench } from "@/features/accounting-fmis/components/accounting-module-workbench"
import { getAccountingModuleBySlug } from "@/features/accounting-fmis/accounting-modules"

export default function ChartOfAccountsPage() {
	const module = getAccountingModuleBySlug("chart-of-accounts")
	if (!module) notFound()
	return <AccountingModuleWorkbench module={module} />
}
