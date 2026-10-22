import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { BiAnalyticsService } from "./bi-analytics.service"

@PlatformAdministration()
@Controller()
export class BiAnalyticsController {
	constructor(private readonly service: BiAnalyticsService) {}

	@Implement(v1.biDashboard.get)
	async getDashboard(
		@Session()
		session: UserSession
	) {
		return implement(v1.biDashboard.get).handler(async ({ input }) =>
			this.service.getDashboard(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.biDashboard.export)
	async exportDashboard(
		@Session()
		session: UserSession
	) {
		return implement(v1.biDashboard.export).handler(async ({ input }) =>
			this.service.exportDashboard(input, session.user.id)
		)
	}

	@Implement(v1.biDashboardWidgets.list)
	async listWidgets(
		@Session()
		session: UserSession
	) {
		return implement(v1.biDashboardWidgets.list).handler(async ({ input }) =>
			this.service.listWidgets(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.biDashboardWidgets.create)
	async createWidget(
		@Session()
		session: UserSession
	) {
		return implement(v1.biDashboardWidgets.create).handler(async ({ input }) =>
			this.service.createWidget(input, session.user.id)
		)
	}

	@Implement(v1.biDashboardWidgets.update)
	async updateWidget(
		@Session()
		session: UserSession
	) {
		return implement(v1.biDashboardWidgets.update).handler(async ({ input }) =>
			this.service.updateWidget(input, session.user.id)
		)
	}

	@Implement(v1.biDashboardWidgets.delete)
	async deleteWidget(
		@Session()
		session: UserSession
	) {
		return implement(v1.biDashboardWidgets.delete).handler(async ({ input }) =>
			this.service.deleteWidget(input.id, session.user.id)
		)
	}

	@Implement(v1.biKpis.list)
	async listKpis() {
		return implement(v1.biKpis.list).handler(async ({ input }) =>
			this.service.listKpis(input ?? {})
		)
	}

	@Implement(v1.biKpis.create)
	async createKpi(
		@Session()
		session: UserSession
	) {
		return implement(v1.biKpis.create).handler(async ({ input }) =>
			this.service.createKpi(input, session.user.id)
		)
	}

	@Implement(v1.biKpis.update)
	async updateKpi(
		@Session()
		session: UserSession
	) {
		return implement(v1.biKpis.update).handler(async ({ input }) =>
			this.service.updateKpi(input, session.user.id)
		)
	}

	@Implement(v1.biKpis.delete)
	async deleteKpi(
		@Session()
		session: UserSession
	) {
		return implement(v1.biKpis.delete).handler(async ({ input }) =>
			this.service.deleteKpi(input.id, session.user.id)
		)
	}

	@Implement(v1.biAnnotations.list)
	async listAnnotations() {
		return implement(v1.biAnnotations.list).handler(async ({ input }) =>
			this.service.listAnnotations(input ?? {})
		)
	}

	@Implement(v1.biAnnotations.create)
	async createAnnotation(
		@Session()
		session: UserSession
	) {
		return implement(v1.biAnnotations.create).handler(async ({ input }) =>
			this.service.createAnnotation(input, session.user.id)
		)
	}

	@Implement(v1.biAnnotations.update)
	async updateAnnotation(
		@Session()
		session: UserSession
	) {
		return implement(v1.biAnnotations.update).handler(async ({ input }) =>
			this.service.updateAnnotation(input, session.user.id)
		)
	}

	@Implement(v1.biAnnotations.delete)
	async deleteAnnotation(
		@Session()
		session: UserSession
	) {
		return implement(v1.biAnnotations.delete).handler(async ({ input }) =>
			this.service.deleteAnnotation(input.id, session.user.id)
		)
	}
}
