import { Module } from "@nestjs/common"

import { BillingCollectionsController } from "./billing-collections.controller"
import { BillingCollectionsService } from "./billing-collections.service"

@Module({
	controllers: [BillingCollectionsController],
	providers: [BillingCollectionsService],
	exports: [BillingCollectionsService],
})
export class BillingCollectionsModule {}
