import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { LooseleafBooksService } from "./looseleaf-books.service"

@Controller()
export class LooseleafBooksController {
	constructor(private readonly service: LooseleafBooksService) {}

	@Implement(v1.looseleafBooks.list)
	async list(@Session() session: UserSession) {
		return implement(v1.looseleafBooks.list).handler(async ({ input }) =>
			this.service.list(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.looseleafBooks.get)
	async get(@Session() session: UserSession) {
		return implement(v1.looseleafBooks.get).handler(async ({ input }) =>
			this.service.get(input.id, session.user.id)
		)
	}

	@Implement(v1.looseleafBooks.create)
	async create(@Session() session: UserSession) {
		return implement(v1.looseleafBooks.create).handler(async ({ input }) =>
			this.service.create(input, session.user.id)
		)
	}

	@Implement(v1.looseleafBooks.update)
	async update(@Session() session: UserSession) {
		return implement(v1.looseleafBooks.update).handler(async ({ input }) =>
			this.service.update(input, session.user.id)
		)
	}

	@Implement(v1.looseleafBooks.delete)
	async delete(@Session() session: UserSession) {
		return implement(v1.looseleafBooks.delete).handler(async ({ input }) =>
			this.service.remove(input.id, session.user.id)
		)
	}
}
