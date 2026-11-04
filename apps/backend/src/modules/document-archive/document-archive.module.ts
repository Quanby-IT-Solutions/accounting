import { Module } from "@nestjs/common"

import { S3Module } from "../s3/s3.module"
import { DocumentArchiveController } from "./document-archive.controller"
import { DocumentArchiveService } from "./document-archive.service"

@Module({
	imports: [S3Module],
	controllers: [DocumentArchiveController],
	providers: [DocumentArchiveService],
	exports: [DocumentArchiveService],
})
export class DocumentArchiveModule {}
