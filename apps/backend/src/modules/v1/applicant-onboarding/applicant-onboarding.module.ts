import { Module } from "@nestjs/common"

import { S3Module } from "../../s3/s3.module"
import { UsersModule } from "../users/users.module"
import { ApplicantOnboardingUploadGuard } from "./applicant-onboarding-upload.guard"
import {
	ApplicantOnboardingController,
	ApplicantOnboardingDocumentController,
} from "./applicant-onboarding.controller"
import { ApplicantOnboardingService } from "./applicant-onboarding.service"

@Module({
	imports: [S3Module, UsersModule],
	controllers: [ApplicantOnboardingController, ApplicantOnboardingDocumentController],
	providers: [ApplicantOnboardingService, ApplicantOnboardingUploadGuard],
})
export class ApplicantOnboardingModule {}
