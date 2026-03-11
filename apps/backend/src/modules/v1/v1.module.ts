import { Module } from "@nestjs/common"

import { ExamplesModule } from "./examples/examples.module"
import { GamStateModule } from "./gam-state/gam-state.module"
import { HealthModule } from "./health/health.module"
import { UsersModule } from "./users/users.module"

@Module({
	imports: [ExamplesModule, HealthModule, UsersModule, GamStateModule],
})
export class V1Module {}
