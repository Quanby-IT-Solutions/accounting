import { BadRequestException, Body, Controller, Delete, Get, Put, Query } from "@nestjs/common"

import { AssetAssetClassificationPageService } from "./asset-asset-classification.service"

type UpsertPageStateBody = {
	collectionKey?: string
	payload?: unknown
	action?: string
	description?: string
	actorId?: string | null
}

@Controller({ path: "pages/asset-asset-classification", version: "1" })
export class AssetAssetClassificationPageController {
	constructor(private readonly service: AssetAssetClassificationPageService) {}

	@Get()
	getCollection(@Query("collection") collection?: string) {
		return this.service.getCollection(collection ?? "rows")
	}

	@Get("collections")
	listCollections() {
		return this.service.listCollections()
	}

	@Put()
	upsertCollection(@Body() body: UpsertPageStateBody) {
		if (!body || !("payload" in body)) throw new BadRequestException("Missing payload.")
		return this.service.upsertCollection({
			collectionKey: body.collectionKey,
			payload: body.payload,
			action: body.action,
			description: body.description,
			actorId: body.actorId,
		})
	}

	@Delete()
	deleteCollection(@Body() body?: Omit<UpsertPageStateBody, "payload">) {
		return this.service.deleteCollection({
			collectionKey: body?.collectionKey,
			action: body?.action,
			description: body?.description,
			actorId: body?.actorId,
		})
	}
}
