import { canCurrentUserAccessRoute } from "@/core/lib/user-route-access"
import PurchaseDocumentsWorkspace from "@/features/accounts-payable/components/purchase-documents-workspace"

export default async function PurchaseOrdersPage() {
	const canAccessPayments = await canCurrentUserAccessRoute("/accounting/payments")
	return (
		<PurchaseDocumentsWorkspace
			documentKind="purchase_order"
			canAccessPayments={canAccessPayments}
		/>
	)
}
