import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { AdjustmentDocumentsService } from "./adjustment-documents.service"

@Controller()
export class AdjustmentDocumentsController {
	constructor(private readonly service: AdjustmentDocumentsService) {}

	@Implement(v1.adjustmentDocuments.get)
	async get(@Session() session: UserSession) {
		return implement(v1.adjustmentDocuments.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.adjustmentDocuments.recordOutput)
	async recordOutput(@Session() session: UserSession) {
		return implement(v1.adjustmentDocuments.recordOutput).handler(async ({ input }) =>
			this.service.recordOutput(input, session.user.id)
		)
	}
}
