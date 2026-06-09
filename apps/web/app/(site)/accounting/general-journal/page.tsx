import { notFound } from "next/navigation"

import { AccountingModuleWorkbench } from "@/features/accounting-fmis/components/accounting-module-workbench"
import { getAccountingModuleBySlug } from "@/features/accounting-fmis/accounting-modules"

export default function GeneralJournalPage() {
	const module = getAccountingModuleBySlug("general-journal")
	if (!module) notFound()
	return <AccountingModuleWorkbench module={module} />
}
