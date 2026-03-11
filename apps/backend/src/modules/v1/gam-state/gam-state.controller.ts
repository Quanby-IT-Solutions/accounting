import { BadRequestException, Body, Controller, Delete, Get, Param, Put, Query } from "@nestjs/common"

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

	@Get("logs")
	async listLogs(
		@Query("search") search?: string,
		@Query("moduleKey") moduleKey?: string,
		@Query("action") action?: string,
		@Query("dateFrom") dateFrom?: string,
		@Query("dateTo") dateTo?: string,
		@Query("page") page?: string,
		@Query("pageSize") pageSize?: string,
	) {
		const parsedDateFrom = dateFrom ? new Date(dateFrom) : undefined
		const parsedDateTo = dateTo ? new Date(dateTo) : undefined
		return this.gamStateService.listActivityLogs({
			search,
			moduleKey,
			action,
			dateFrom: parsedDateFrom && !Number.isNaN(parsedDateFrom.getTime()) ? parsedDateFrom : undefined,
			dateTo: parsedDateTo && !Number.isNaN(parsedDateTo.getTime()) ? parsedDateTo : undefined,
			page: page ? Number(page) : undefined,
			pageSize: pageSize ? Number(pageSize) : undefined,
		})
	}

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

	@Delete(":module/:collection")
	async deleteCollection(
		@Param("module") moduleName: string,
		@Param("collection") collectionName: string,
		@Body() body?: Pick<UpsertGamStateBody, "action" | "description" | "actorId">,
	) {
		const moduleKey = decodeURIComponent(moduleName)
		const collectionKey = decodeURIComponent(collectionName)
		return this.gamStateService.deleteCollection({
			moduleKey,
			collectionKey,
			action: body?.action,
			description: body?.description,
			actorId: body?.actorId,
		})
	}
}
