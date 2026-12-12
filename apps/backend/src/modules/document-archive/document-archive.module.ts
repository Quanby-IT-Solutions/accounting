import { Module } from "@nestjs/common"

import { S3Module } from "../s3/s3.module"
import { ArchiveAccessService } from "./archive-access.service"
import { DocumentArchiveController } from "./document-archive.controller"
import { DocumentArchiveService } from "./document-archive.service"
import { InvoiceJsonController } from "./invoice-json.controller"

@Module({
	imports: [S3Module],
	controllers: [DocumentArchiveController, InvoiceJsonController],
	providers: [DocumentArchiveService, ArchiveAccessService],
	exports: [DocumentArchiveService, ArchiveAccessService],
})
export class DocumentArchiveModule {}
