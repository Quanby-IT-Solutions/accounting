import { Module } from "@nestjs/common"

import { DepartmentsModule } from "./departments/departments.module"
import { ExamplesModule } from "./examples/examples.module"
import { GamDocumentsModule } from "./gam-documents/gam-documents.module"
import { GamStateModule } from "./gam-state/gam-state.module"
import { HealthModule } from "./health/health.module"
import { InventoryBatchesModule } from "./inventory-batches/inventory-batches.module"
import { ItemsModule } from "./items/items.module"
import { PagesModule } from "./pages/pages.module"
import { UsersModule } from "./users/users.module"

@Module({
	imports: [ExamplesModule, HealthModule, UsersModule, DepartmentsModule, ItemsModule, GamStateModule, GamDocumentsModule, PagesModule, InventoryBatchesModule],
})
export class V1Module {}
