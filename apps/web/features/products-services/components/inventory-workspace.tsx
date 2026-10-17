import { PsmsModulePage } from "@/core/components/psms-module-page"
import { canAccessAnyCapability, extractAppRole } from "@/core/lib/app-access"
import { getSession } from "@/services/better-auth/auth-server"

import { CatalogInventoryNav } from "./catalog-inventory-nav"
import { InventoryListing } from "./inventory-listing"

export async function InventoryWorkspace() {
	const session = await getSession()
	if (!canAccessAnyCapability(extractAppRole(session?.user), ["setup.products_services"])) {
		return (
			<PsmsModulePage
				title="Inventory Listing"
				description="Stock counts, valuation, and accounting reconciliation."
			>
				<p className="text-muted-foreground text-sm">
					You do not have access to this accounting page.
				</p>
			</PsmsModulePage>
		)
	}
	return (
		<PsmsModulePage
			title="Inventory Listing"
			description="Stock counts, valuation, and accounting reconciliation."
		>
			<div className="space-y-5">
				<CatalogInventoryNav active="inventory" />
				<InventoryListing />
			</div>
		</PsmsModulePage>
	)
}
