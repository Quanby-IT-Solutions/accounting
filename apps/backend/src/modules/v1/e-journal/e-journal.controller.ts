import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { EJournalService } from "./e-journal.service"

@Controller()
export class EJournalController {
	constructor(private readonly service: EJournalService) {}
	@Implement(v1.eJournal.preview)
	preview(@Session() session: UserSession) {
		return implement(v1.eJournal.preview).handler(({ input }) =>
			this.service.preview(input, session.user.id)
		)
	}
	@Implement(v1.eJournal.export)
	export(@Session() session: UserSession) {
		return implement(v1.eJournal.export).handler(({ input }) =>
			this.service.export(input, session.user.id)
		)
	}
	@Implement(v1.eJournal.listManifests)
	list(@Session() session: UserSession) {
		return implement(v1.eJournal.listManifests).handler(({ input }) =>
			this.service.listManifests(input ?? {}, session.user.id)
		)
	}
}
