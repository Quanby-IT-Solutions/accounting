import { ApAgingWorkspace } from "@/features/accounts-payable/components/ap-aging-workspace"
import PurchaseDocumentsWorkspace from "@/features/accounts-payable/components/purchase-documents-workspace"

export default async function AccountsPayablePage({
	searchParams,
}: {
	searchParams: Promise<{ view?: string | string[] }>
}) {
	if ((await searchParams).view === "aging") return <ApAgingWorkspace />
	return <PurchaseDocumentsWorkspace documentKind="invoice" />
}
