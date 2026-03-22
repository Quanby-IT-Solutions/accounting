import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { ApprovalSequenceService } from "./approval-sequence.service"

@Controller()
export class ApprovalSequenceController {
	constructor(private readonly service: ApprovalSequenceService) {}

	@Implement(v1.approvalSequence.list)
	async list() {
		return implement(v1.approvalSequence.list).handler(async ({ input }) => {
			return this.service.list(input?.documentType)
		})
	}

	@Implement(v1.approvalSequence.upsert)
	async upsert() {
		return implement(v1.approvalSequence.upsert).handler(async ({ input }) => {
			return this.service.upsert(input)
		})
	}

	@Implement(v1.approvalSequence.activate)
	async activate() {
		return implement(v1.approvalSequence.activate).handler(async ({ input }) => {
			return this.service.activate(input)
		})
	}
}
