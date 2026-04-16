import { notFound } from "next/navigation"

import { AccountingModuleWorkbench } from "@/features/accounting-fmis/components/accounting-module-workbench"
import { getAccountingModuleBySlug } from "@/features/accounting-fmis/accounting-modules"

export default async function AccountingModulePage({
	params,
}: {
	params: Promise<{ module: string }>
}) {
	const { module } = await params
	const accountingModule = getAccountingModuleBySlug(module)

	if (!accountingModule) {
		notFound()
	}

	return <AccountingModuleWorkbench module={accountingModule} />
}
