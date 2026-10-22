import { Module } from "@nestjs/common"

import { S3Module } from "../s3/s3.module"
import { StorageAccessService } from "./storage-access.service"
import { UploadAdmissionGuard } from "./upload-admission.guard"
import { UploadController } from "./upload.controller"

@Module({
	imports: [S3Module],
	controllers: [UploadController],
	providers: [StorageAccessService, UploadAdmissionGuard],
})
export class UploadModule {}
