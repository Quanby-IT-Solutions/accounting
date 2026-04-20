import { Module } from "@nestjs/common"

import { DeliveryReceiptsModule } from "./delivery-receipts/delivery-receipts.module"
import { InspectionPurchaseOrdersModule } from "./inspection-purchase-orders/inspection-purchase-orders.module"
import { ObligationRequestsModule } from "./obligation-requests/obligation-requests.module"
import { SupplyPurchaseOrdersModule } from "./supply-purchase-orders/supply-purchase-orders.module"

@Module({
	imports: [
		ObligationRequestsModule,
		SupplyPurchaseOrdersModule,
		InspectionPurchaseOrdersModule,
		DeliveryReceiptsModule,
	],
	exports: [
		ObligationRequestsModule,
		SupplyPurchaseOrdersModule,
		InspectionPurchaseOrdersModule,
		DeliveryReceiptsModule,
	],
})
export class ProcurementOpsModule {}
