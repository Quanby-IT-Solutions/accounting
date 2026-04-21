import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { AssetsService } from "./assets.service"

@Controller()
export class AssetsController {
	constructor(private readonly service: AssetsService) {}

	@Implement(v1.assets.list)
	async listAssets() {
		return implement(v1.assets.list).handler(async ({ input }) => {
			return this.service.list(input)
		})
	}

	@Implement(v1.assets.get)
	async getAsset() {
		return implement(v1.assets.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.assets.create)
	async createAsset() {
		return implement(v1.assets.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.assets.references)
	async getReferences() {
		return implement(v1.assets.references).handler(async () => {
			return this.service.listReferences()
		})
	}

	@Implement(v1.assetLifecycleEvents.list)
	async listLifecycleEvents() {
		return implement(v1.assetLifecycleEvents.list).handler(async ({ input }) => {
			return this.service.listLifecycleEvents(input)
		})
	}

	@Implement(v1.assetLifecycleEvents.create)
	async createLifecycleEvent() {
		return implement(v1.assetLifecycleEvents.create).handler(async ({ input }) => {
			return this.service.createLifecycleEvent(input)
		})
	}

	@Implement(v1.assetDisposals.list)
	async listDisposals() {
		return implement(v1.assetDisposals.list).handler(async ({ input }) => {
			return this.service.listDisposals(input)
		})
	}

	@Implement(v1.assetDisposals.create)
	async createDisposal() {
		return implement(v1.assetDisposals.create).handler(async ({ input }) => {
			return this.service.createDisposal(input)
		})
	}

	@Implement(v1.assetAuditTrail.list)
	async listAuditTrail() {
		return implement(v1.assetAuditTrail.list).handler(async ({ input }) => {
			return this.service.listAuditTrail(input)
		})
	}
}
