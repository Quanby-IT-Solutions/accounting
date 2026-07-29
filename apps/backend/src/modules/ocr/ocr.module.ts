import { Module } from "@nestjs/common"

import { S3Module } from "@/modules/s3/s3.module"

import { OcrController } from "./ocr.controller"
import { TextractService } from "./textract.service"

@Module({
	imports: [S3Module],
	controllers: [OcrController],
	providers: [TextractService],
})
export class OcrModule {}
