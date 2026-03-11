import { Module } from "@nestjs/common"

import { SuperadminPropertyTypePageController } from "./superadmin-property-type.controller"
import { SuperadminPropertyTypePageService } from "./superadmin-property-type.service"

@Module({
	controllers: [SuperadminPropertyTypePageController],
	providers: [SuperadminPropertyTypePageService],
	exports: [SuperadminPropertyTypePageService],
})
export class SuperadminPropertyTypePageModule {}
