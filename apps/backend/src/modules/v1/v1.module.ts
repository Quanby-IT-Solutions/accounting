import { Module } from "@nestjs/common"

import { ExamplesModule } from "./examples/examples.module"
import { GamDocumentsModule } from "./gam-documents/gam-documents.module"
import { GamStateModule } from "./gam-state/gam-state.module"
import { HealthModule } from "./health/health.module"
import { PagesModule } from "./pages/pages.module"
import { UsersModule } from "./users/users.module"

@Module({
	imports: [ExamplesModule, HealthModule, UsersModule, GamStateModule, GamDocumentsModule, PagesModule],
})
export class V1Module {}
