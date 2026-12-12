import {
	BadRequestException,
	Body,
	Controller,
	Delete,
	Get,
	Param,
	Post,
	Put,
	Query,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { RequireAnyPage } from "@/common/security/require-any-page"

import { GamStateService } from "./gam-state.service"
import { InventoryMovementService, stockMovementInput } from "./inventory-movement.service"

type UpsertGamStateBody = {
	payload?: unknown
	action?: string
	description?: string
	expectedUpdatedAt?: string | null
}

@Controller({ path: "gam/state", version: "1" })
export class GamStateController {
	constructor(
		private readonly gamStateService: GamStateService,
		private readonly inventory: InventoryMovementService
	) {}

	@Post("inventory/movements")
	@RequireAnyPage("/supply/inventory-item")
	stockMovement(@Body() body: unknown, @Session() session: UserSession) {
		const result = stockMovementInput.safeParse(body)
		if (!result.success)
			throw new BadRequestException(result.error.issues.map(issue => issue.message))
		return this.inventory.move(result.data, session.user.id)
	}

	@Get("logs")
	async listLogs(
		@Session() session: UserSession,
		@Query("search") search?: string,
		@Query("moduleKey") moduleKey?: string,
		@Query("action") action?: string,
		@Query("dateFrom") dateFrom?: string,
		@Query("dateTo") dateTo?: string,
		@Query("page") page?: string,
		@Query("pageSize") pageSize?: string
	) {
		const parsedDateFrom = dateFrom ? new Date(dateFrom) : undefined
		const parsedDateTo = dateTo ? new Date(dateTo) : undefined
		return this.gamStateService.listActivityLogs(session.user.id, {
			search,
			moduleKey,
			action,
			dateFrom:
				parsedDateFrom && !Number.isNaN(parsedDateFrom.getTime()) ? parsedDateFrom : undefined,
			dateTo: parsedDateTo && !Number.isNaN(parsedDateTo.getTime()) ? parsedDateTo : undefined,
			page: page ? Number(page) : undefined,
			pageSize: pageSize ? Number(pageSize) : undefined,
		})
	}

	@Get(":module/:collection")
	async getCollection(
		@Session() session: UserSession,
		@Param("module") moduleName: string,
		@Param("collection") collectionName: string
	) {
		const moduleKey = decodeURIComponent(moduleName)
		const collectionKey = decodeURIComponent(collectionName)
		return this.gamStateService.getCollection(moduleKey, collectionKey, session.user.id)
	}

	@Put(":module/:collection")
	async upsertCollection(
		@Session() session: UserSession,
		@Param("module") moduleName: string,
		@Param("collection") collectionName: string,
		@Body() body: UpsertGamStateBody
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
			actorId: session.user.id,
			expectedUpdatedAt: body.expectedUpdatedAt,
		})
	}

	@Delete(":module/:collection")
	async deleteCollection(
		@Session() session: UserSession,
		@Param("module") moduleName: string,
		@Param("collection") collectionName: string,
		@Body() body?: Pick<UpsertGamStateBody, "action" | "description" | "expectedUpdatedAt">
	) {
		const moduleKey = decodeURIComponent(moduleName)
		const collectionKey = decodeURIComponent(collectionName)
		return this.gamStateService.deleteCollection({
			moduleKey,
			collectionKey,
			action: body?.action,
			description: body?.description,
			actorId: session.user.id,
			expectedUpdatedAt: body?.expectedUpdatedAt,
		})
	}
}
