import { Module } from "@nestjs/common"

import { EJournalController } from "./e-journal.controller"
import { EJournalService } from "./e-journal.service"

@Module({ controllers: [EJournalController], providers: [EJournalService] })
export class EJournalModule {}
