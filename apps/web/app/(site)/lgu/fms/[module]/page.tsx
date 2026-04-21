import { notFound } from "next/navigation"

import { FinanceModuleWorkbench } from "@/features/finance-core/components/finance-module-workbench"
import { getFinanceModuleBySlug } from "@/features/finance-core/finance-config"

export default async function Page({ params }: { params: Promise<{ module: string }> }) {
	const { module: slug } = await params
	const financeModule = getFinanceModuleBySlug(slug)

	if (!financeModule) notFound()

	return <FinanceModuleWorkbench module={financeModule} />
}
