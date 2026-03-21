import { Module } from "@nestjs/common"

import { EnduserIssuedItemsPageController } from "./enduser-issued-items.controller"
import { EnduserIssuedItemsPageService } from "./enduser-issued-items.service"

@Module({
	controllers: [EnduserIssuedItemsPageController],
	providers: [EnduserIssuedItemsPageService],
	exports: [EnduserIssuedItemsPageService],
})
export class EnduserIssuedItemsPageModule {}
