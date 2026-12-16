import { Module } from "@nestjs/common"

import { S3Module } from "../../s3/s3.module"
import { UsersModule } from "../users/users.module"
import { BranchRequestUploadGuard } from "./branch-request-upload.guard"
import {
	BranchRequestDocumentsController,
	BranchRequestsController,
} from "./branch-requests.controller"
import { BranchRequestsService } from "./branch-requests.service"

@Module({
	imports: [S3Module, UsersModule],
	controllers: [BranchRequestsController, BranchRequestDocumentsController],
	providers: [BranchRequestsService, BranchRequestUploadGuard],
})
export class BranchRequestsModule {}
