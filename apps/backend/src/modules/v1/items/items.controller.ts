import { Controller, Get, Post, Patch, Delete, Query, Param, Body, HttpCode, HttpStatus } from "@nestjs/common"

import { ItemsService } from "./items.service"

@Controller("items")
export class ItemsController {
	constructor(private readonly itemsService: ItemsService) {}

	@Get()
	async list(@Query("search") search?: string) {
		return this.itemsService.list(search)
	}

	@Get(":id")
	async get(@Param("id") id: string) {
		return this.itemsService.get(Number(id))
	}

	@Post()
	@HttpCode(HttpStatus.CREATED)
	async create(@Body() body: any) {
		return this.itemsService.create(body)
	}

	@Patch(":id")
	async update(@Param("id") id: string, @Body() body: any) {
		return this.itemsService.update(Number(id), body)
	}

	@Delete(":id")
	@HttpCode(HttpStatus.NO_CONTENT)
	async delete(@Param("id") id: string) {
		await this.itemsService.delete(Number(id))
	}
}
