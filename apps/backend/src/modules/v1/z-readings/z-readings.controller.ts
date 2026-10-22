import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { ZReadingsService } from "./z-readings.service"

@Controller()
@PlatformAdministration()
export class ZReadingsController {
	constructor(private readonly service: ZReadingsService) {}

	@Implement(v1.zReadings.health)
	async health() {
		return implement(v1.zReadings.health).handler(async () => this.service.health())
	}

	@Implement(v1.zReadings.list)
	async list() {
		return implement(v1.zReadings.list).handler(async ({ input }) => this.service.list(input ?? {}))
	}

	@Implement(v1.zReadings.get)
	async get() {
		return implement(v1.zReadings.get).handler(async ({ input }) => this.service.get(input.id))
	}

	@Implement(v1.zReadings.close)
	async close() {
		return implement(v1.zReadings.close).handler(async ({ input }) => this.service.close(input))
	}

	@Implement(v1.zReadings.review)
	async review() {
		return implement(v1.zReadings.review).handler(async ({ input }) => this.service.review(input))
	}

	@Implement(v1.zReadings.file)
	async file() {
		return implement(v1.zReadings.file).handler(async ({ input }) => this.service.file(input))
	}

	@Implement(v1.zReadings.update)
	async update() {
		return implement(v1.zReadings.update).handler(async ({ input }) => this.service.update(input))
	}

	@Implement(v1.zReadings.print)
	async print() {
		return implement(v1.zReadings.print).handler(async ({ input }) => this.service.print(input))
	}

	@Implement(v1.zReadings.export)
	async export() {
		return implement(v1.zReadings.export).handler(async ({ input }) => this.service.export(input))
	}

	@Implement(v1.zReadings.correct)
	async correct() {
		return implement(v1.zReadings.correct).handler(async ({ input }) => this.service.correct(input))
	}
}
