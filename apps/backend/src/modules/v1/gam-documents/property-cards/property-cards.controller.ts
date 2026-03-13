import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { PropertyCardsService } from "./property-cards.service"

@Controller()
export class PropertyCardsController {
	constructor(private readonly service: PropertyCardsService) {}

	@Implement(v1.propertyCards.list)
	async list() {
		return implement(v1.propertyCards.list).handler(async () => {
			return this.service.list()
		})
	}

	@Implement(v1.propertyCards.get)
	async get() {
		return implement(v1.propertyCards.get).handler(async ({ input }) => {
			return this.service.get(input.id)
		})
	}

	@Implement(v1.propertyCards.create)
	async create() {
		return implement(v1.propertyCards.create).handler(async ({ input }) => {
			return this.service.create(input)
		})
	}

	@Implement(v1.propertyCards.update)
	async update() {
		return implement(v1.propertyCards.update).handler(async ({ input }) => {
			return this.service.update(input)
		})
	}

	@Implement(v1.propertyCards.delete)
	async remove() {
		return implement(v1.propertyCards.delete).handler(async ({ input }) => {
			return this.service.remove(input.id)
		})
	}
}
