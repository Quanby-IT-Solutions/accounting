import { Module } from "@nestjs/common"

import { OcrUploadService } from "./ocr-upload.service"
import { OcrController } from "./ocr.controller"
import { PaddleOcrService } from "./paddleocr.service"

@Module({
	controllers: [OcrController],
	providers: [PaddleOcrService, OcrUploadService],
})
export class OcrModule {}
