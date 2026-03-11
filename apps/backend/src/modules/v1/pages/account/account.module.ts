import { Module } from "@nestjs/common"

import { AccountPageController } from "./account.controller"
import { AccountPageService } from "./account.service"

@Module({
	controllers: [AccountPageController],
	providers: [AccountPageService],
	exports: [AccountPageService],
})
export class AccountPageModule {}
