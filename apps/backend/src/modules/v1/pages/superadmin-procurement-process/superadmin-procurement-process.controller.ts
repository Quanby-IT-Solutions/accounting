import { BadRequestException, Body, Controller, Delete, Get, Put, Query } from "@nestjs/common"

import { SuperadminProcurementProcessPageService } from "./superadmin-procurement-process.service"

type UpsertPageStateBody = {
	collectionKey?: string
	payload?: unknown
	action?: string
	description?: string
	actorId?: string | null
}

@Controller({ path: "pages/superadmin-procurement-process", version: "1" })
export class SuperadminProcurementProcessPageController {
	constructor(private readonly service: SuperadminProcurementProcessPageService) {}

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
