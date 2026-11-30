import { Module } from "@nestjs/common"

import { BirTechnicalController } from "./bir-technical.controller"
import { BirTechnicalService } from "./bir-technical.service"

@Module({
	controllers: [BirTechnicalController],
	providers: [BirTechnicalService],
})
export class BirTechnicalModule {}
