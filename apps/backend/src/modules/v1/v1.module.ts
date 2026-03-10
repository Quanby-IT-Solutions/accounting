import { Module } from "@nestjs/common"

import { ExamplesModule } from "./examples/examples.module"
import { HealthModule } from "./health/health.module"
import { UsersModule } from "./users/users.module"

@Module({
	imports: [ExamplesModule, HealthModule, UsersModule],
})
export class V1Module {}
