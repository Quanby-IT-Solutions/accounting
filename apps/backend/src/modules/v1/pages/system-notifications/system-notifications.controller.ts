import { BadRequestException, Body, Controller, Delete, Get, Put, Query } from "@nestjs/common"

import { SystemNotificationsPageService } from "./system-notifications.service"

type UpsertPageStateBody = {
	collectionKey?: string
	payload?: unknown
	action?: string
	description?: string
	actorId?: string | null
}

@Controller({ path: "pages/system-notifications", version: "1" })
export class SystemNotificationsPageController {
	constructor(private readonly service: SystemNotificationsPageService) {}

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
		if ((body.collectionKey ?? "rows") === "items") {
			throw new BadRequestException(
				"Notifications are generated automatically from system activity."
			)
		}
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
		if ((body?.collectionKey ?? "rows") === "items") {
			throw new BadRequestException(
				"Notifications are generated automatically from system activity."
			)
		}
		return this.service.deleteCollection({
			collectionKey: body?.collectionKey,
			action: body?.action,
			description: body?.description,
			actorId: body?.actorId,
		})
	}
}
