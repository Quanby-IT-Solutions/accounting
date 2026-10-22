import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { XReadingsService } from "./x-readings.service"

@Controller()
@PlatformAdministration()
export class XReadingsController {
	constructor(private readonly service: XReadingsService) {}

	@Implement(v1.xReadings.health)
	async health() {
		return implement(v1.xReadings.health).handler(async () => this.service.health())
	}

	@Implement(v1.xReadings.list)
	async list() {
		return implement(v1.xReadings.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.xReadings.get)
	async get() {
		return implement(v1.xReadings.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.xReadings.generate)
	async generate() {
		return implement(v1.xReadings.generate).handler(async ({ input }) =>
			this.service.generate(input)
		)
	}

	@Implement(v1.xReadings.review)
	async review() {
		return implement(v1.xReadings.review).handler(async ({ input }) => this.service.review(input))
	}

	@Implement(v1.xReadings.update)
	async update() {
		return implement(v1.xReadings.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.xReadings.print)
	async print() {
		return implement(v1.xReadings.print).handler(async ({ input }) => this.service.print(input))
	}

	@Implement(v1.xReadings.export)
	async export() {
		return implement(v1.xReadings.export).handler(async ({ input }) => this.service.export(input))
	}
}
