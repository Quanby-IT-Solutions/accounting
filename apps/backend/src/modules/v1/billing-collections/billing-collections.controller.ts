import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { BillingCollectionsService } from "./billing-collections.service"

@PlatformAdministration()
@Controller()
export class BillingCollectionsController {
	constructor(private readonly service: BillingCollectionsService) {}

	@Implement(v1.billingRecords.list)
	async listRecords() {
		return implement(v1.billingRecords.list).handler(async ({ input }) =>
			this.service.listRecords(input ?? {})
		)
	}

	@Implement(v1.billingRecords.get)
	async getRecord() {
		return implement(v1.billingRecords.get).handler(async ({ input }) =>
			this.service.getRecord(input.id)
		)
	}

	@Implement(v1.billingRecords.create)
	async createRecord() {
		return implement(v1.billingRecords.create).handler(async ({ input }) =>
			this.service.createRecord(input)
		)
	}

	@Implement(v1.billingRecords.update)
	async updateRecord() {
		return implement(v1.billingRecords.update).handler(async ({ input }) =>
			this.service.updateRecord(input)
		)
	}

	@Implement(v1.billingRecords.setStatus)
	async setRecordStatus() {
		return implement(v1.billingRecords.setStatus).handler(async ({ input }) =>
			this.service.setRecordStatus(input)
		)
	}

	@Implement(v1.billingCollections.list)
	async listCollections() {
		return implement(v1.billingCollections.list).handler(async ({ input }) =>
			this.service.listCollections(input ?? {})
		)
	}

	@Implement(v1.billingCollections.create)
	async createCollection() {
		return implement(v1.billingCollections.create).handler(async ({ input }) =>
			this.service.createCollection(input)
		)
	}
}
