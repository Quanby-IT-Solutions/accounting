import { BadRequestException, Body, Controller, Get, Header, Module, Post } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { propertyEquipmentCommandSchema } from "@repo/contracts"

import { RequireAnyPage } from "@/common/security/require-any-page"

import { AccountingEngineModule } from "../accounting-engine/accounting-engine.module"
import { PropertyEquipmentService } from "./property-equipment.service"

@Controller({ path: "property-equipment", version: "1" })
@RequireAnyPage("/accounting/property-equipment")
class PropertyEquipmentController {
	constructor(private readonly service: PropertyEquipmentService) {}

	@Get()
	@Header("Cache-Control", "private, no-store")
	get(@Session() session: UserSession) {
		return this.service.get(session.user.id)
	}

	@Post()
	@Header("Cache-Control", "private, no-store")
	change(@Body() body: unknown, @Session() session: UserSession) {
		const parsed = propertyEquipmentCommandSchema.safeParse(body)
		if (!parsed.success)
			throw new BadRequestException(parsed.error.issues.map(issue => issue.message))
		return this.service.change(parsed.data, session.user.id)
	}
}

@Module({
	imports: [AccountingEngineModule],
	controllers: [PropertyEquipmentController],
	providers: [PropertyEquipmentService],
})
export class PropertyEquipmentModule {}
