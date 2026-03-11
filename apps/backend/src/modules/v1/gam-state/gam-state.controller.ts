import { BadRequestException, Body, Controller, Get, Param, Put } from "@nestjs/common"

import { GamStateService } from "./gam-state.service"

type UpsertGamStateBody = {
	payload?: unknown
	action?: string
	description?: string
	actorId?: string | null
}

@Controller({ path: "gam/state", version: "1" })
export class GamStateController {
	constructor(private readonly gamStateService: GamStateService) {}

	@Get(":module/:collection")
	async getCollection(@Param("module") moduleName: string, @Param("collection") collectionName: string) {
		const moduleKey = decodeURIComponent(moduleName)
		const collectionKey = decodeURIComponent(collectionName)
		return this.gamStateService.getCollection(moduleKey, collectionKey)
	}

	@Put(":module/:collection")
	async upsertCollection(
		@Param("module") moduleName: string,
		@Param("collection") collectionName: string,
		@Body() body: UpsertGamStateBody,
	) {
		if (!body || !("payload" in body)) {
			throw new BadRequestException("Missing payload.")
		}

		const moduleKey = decodeURIComponent(moduleName)
		const collectionKey = decodeURIComponent(collectionName)
		return this.gamStateService.upsertCollection({
			moduleKey,
			collectionKey,
			payload: body.payload,
			action: body.action,
			description: body.description,
			actorId: body.actorId,
		})
	}
}
