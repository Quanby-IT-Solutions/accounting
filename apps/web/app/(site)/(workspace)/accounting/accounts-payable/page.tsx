import { canCurrentUserAccessRoute } from "@/core/lib/user-route-access"
import { ApAgingWorkspace } from "@/features/accounts-payable/components/ap-aging-workspace"
import { ApExpenseWorkspace } from "@/features/accounts-payable/components/ap-expense-workspace"
import PurchaseDocumentsWorkspace from "@/features/accounts-payable/components/purchase-documents-workspace"

export default async function AccountsPayablePage({
	searchParams,
}: {
	searchParams: Promise<{ view?: string | string[] }>
}) {
	const view = (await searchParams).view
	if (view === "aging") return <ApAgingWorkspace />
	if (view === "expenses") return <ApExpenseWorkspace />
	const canAccessPayments = await canCurrentUserAccessRoute("/accounting/payments")
	return <PurchaseDocumentsWorkspace documentKind="invoice" canAccessPayments={canAccessPayments} />
}
