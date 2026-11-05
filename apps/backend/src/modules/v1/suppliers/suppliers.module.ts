import { Module } from "@nestjs/common"

import { S3Module } from "@/modules/s3/s3.module"
import { UploadAdmissionGuard } from "@/modules/upload/upload-admission.guard"

import { SuppliersController } from "./suppliers.controller"
import { SuppliersService } from "./suppliers.service"

@Module({
	imports: [S3Module],
	controllers: [SuppliersController],
	providers: [SuppliersService, UploadAdmissionGuard],
	exports: [SuppliersService],
})
export class SuppliersModule {}
