import { Module } from "@nestjs/common"

import { RevenueCollectionsController } from "./revenue-collections.controller"
import { RevenueCollectionsService } from "./revenue-collections.service"

@Module({
	controllers: [RevenueCollectionsController],
	providers: [RevenueCollectionsService],
	exports: [RevenueCollectionsService],
})
export class RevenueCollectionsModule {}
