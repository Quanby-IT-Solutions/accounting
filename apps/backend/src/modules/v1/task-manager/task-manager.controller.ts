import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { TaskManagerService } from "./task-manager.service"

function actorFromSession(session: UserSession) {
	const user = session.user as UserSession["user"] & {
		name?: string | null
		fullname?: string | null
		username?: string | null
		email?: string | null
	}
	return {
		id: user.id,
		name: user.fullname ?? user.name ?? user.username ?? user.email ?? null,
	}
}

@PlatformAdministration()
@Controller()
export class TaskManagerController {
	constructor(private readonly service: TaskManagerService) {}

	@Implement(v1.taskManagerTasks.list)
	async listTasks() {
		return implement(v1.taskManagerTasks.list).handler(async ({ input }) =>
			this.service.listTasks(input ?? {})
		)
	}

	@Implement(v1.taskManagerTasks.create)
	async createTask(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTasks.create).handler(async ({ input }) =>
			this.service.createTask(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTasks.createFromTemplate)
	async createTaskFromTemplate(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTasks.createFromTemplate).handler(async ({ input }) =>
			this.service.createTaskFromTemplate(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTasks.update)
	async updateTask(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTasks.update).handler(async ({ input }) =>
			this.service.updateTask(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTasks.updateStatus)
	async updateTaskStatus(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTasks.updateStatus).handler(async ({ input }) =>
			this.service.updateTaskStatus(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTasks.delete)
	async archiveTask(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTasks.delete).handler(async ({ input }) =>
			this.service.archiveTask(input.id, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTemplates.list)
	async listTemplates() {
		return implement(v1.taskManagerTemplates.list).handler(async ({ input }) =>
			this.service.listTemplates(input ?? {})
		)
	}

	@Implement(v1.taskManagerTemplates.create)
	async createTemplate(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTemplates.create).handler(async ({ input }) =>
			this.service.createTemplate(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTemplates.update)
	async updateTemplate(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTemplates.update).handler(async ({ input }) =>
			this.service.updateTemplate(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerTemplates.delete)
	async deactivateTemplate(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerTemplates.delete).handler(async ({ input }) =>
			this.service.deactivateTemplate(input.id, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerComments.list)
	async listComments() {
		return implement(v1.taskManagerComments.list).handler(async ({ input }) =>
			this.service.listComments(input)
		)
	}

	@Implement(v1.taskManagerComments.create)
	async createComment(
		@Session()
		session: UserSession
	) {
		return implement(v1.taskManagerComments.create).handler(async ({ input }) =>
			this.service.createComment(input, actorFromSession(session))
		)
	}

	@Implement(v1.taskManagerAuditEvents.list)
	async listAuditEvents() {
		return implement(v1.taskManagerAuditEvents.list).handler(async ({ input }) =>
			this.service.listAuditEvents(input ?? {})
		)
	}
}
