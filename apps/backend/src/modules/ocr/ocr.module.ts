import { Module } from "@nestjs/common"

import { OcrUploadGateway } from "./ocr-upload.gateway"
import { OcrUploadService } from "./ocr-upload.service"
import { OcrController } from "./ocr.controller"
import { PaddleOcrService } from "./paddleocr.service"

@Module({
	controllers: [OcrController],
	providers: [PaddleOcrService, OcrUploadService, OcrUploadGateway],
})
export class OcrModule {}
