import { Module } from "@nestjs/common"

import { ReleaseLogController } from "./release-log.controller"
import { ReleaseLogService } from "./release-log.service"

@Module({
	controllers: [ReleaseLogController],
	providers: [ReleaseLogService],
})
export class ReleaseLogModule {}
