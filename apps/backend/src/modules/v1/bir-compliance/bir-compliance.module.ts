import { Module } from "@nestjs/common"

import { AnnualWithholdingService } from "./annual-withholding.service"
import { BirComplianceController } from "./bir-compliance.controller"
import { BirComplianceService } from "./bir-compliance.service"
import { BirFilingController } from "./bir-filing.controller"
import { BirFilingReminderService } from "./bir-filing-reminder.service"
import { BirFormDueDateScheduleService } from "./bir-form-due-date-schedule.service"
import { NagerHolidaysService } from "./nager-holidays.service"
import { NotificationsModule } from "../notifications/notifications.module"
import { CreditableWithholdingService } from "./creditable-withholding.service"
import { EwtService } from "./expanded-witholding.service"
import { FinalWithholdingService } from "./final-withholding.service"
import { QuarterlyWithholdingService } from "./quarterly-withholding.service"

@Module({
	imports: [NotificationsModule],
	controllers: [BirComplianceController, BirFilingController],
	providers: [
		BirComplianceService,
		EwtService,
		FinalWithholdingService,
		QuarterlyWithholdingService,
		CreditableWithholdingService,
		AnnualWithholdingService,
				BirFilingReminderService,
		BirFormDueDateScheduleService,
		NagerHolidaysService,
	],
	exports: [BirComplianceService],
})
export class BirComplianceModule {}
