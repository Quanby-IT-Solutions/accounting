import { Module } from "@nestjs/common"

import { SuperadminProductTypePageController } from "./superadmin-product-type.controller"
import { SuperadminProductTypePageService } from "./superadmin-product-type.service"

@Module({
	controllers: [SuperadminProductTypePageController],
	providers: [SuperadminProductTypePageService],
	exports: [SuperadminProductTypePageService],
})
export class SuperadminProductTypePageModule {}
