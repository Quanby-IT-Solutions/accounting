import { Module } from "@nestjs/common"

import { OcrController } from "./ocr.controller"
import { PaddleOcrService } from "./paddleocr.service"

@Module({
	controllers: [OcrController],
	providers: [PaddleOcrService],
})
export class OcrModule {}
