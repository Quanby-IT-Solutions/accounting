import { Module } from "@nestjs/common"

import { SettingsPageController } from "./settings.controller"
import { SettingsPageService } from "./settings.service"

@Module({
	controllers: [SettingsPageController],
	providers: [SettingsPageService],
	exports: [SettingsPageService],
})
export class SettingsPageModule {}
