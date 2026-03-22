import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { DocumentApprovalsService } from "./document-approvals.service"

@Controller()
export class DocumentApprovalsController {
	constructor(private readonly service: DocumentApprovalsService) {}

	@Implement(v1.documentApprovals.submit)
	async submit() {
		return implement(v1.documentApprovals.submit).handler(async ({ input }) => {
			return this.service.submit(input)
		})
	}

	@Implement(v1.documentApprovals.inbox)
	async inbox() {
		return implement(v1.documentApprovals.inbox).handler(async ({ input }) => {
			return this.service.inbox(input)
		})
	}

	@Implement(v1.documentApprovals.act)
	async act() {
		return implement(v1.documentApprovals.act).handler(async ({ input }) => {
			return this.service.act(input)
		})
	}
}
