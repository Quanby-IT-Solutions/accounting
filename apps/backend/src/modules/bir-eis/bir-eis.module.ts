import { Module } from "@nestjs/common"

import { BirEisController } from "./bir-eis.controller"
import { BirEisService } from "./bir-eis.service"
import { BIR_EIS_CAPTURE } from "./eis-capture-token"

@Module({
	controllers: [BirEisController],
	providers: [BirEisService, { provide: BIR_EIS_CAPTURE, useExisting: BirEisService }],
	exports: [BirEisService, BIR_EIS_CAPTURE],
})
export class BirEisModule {}
