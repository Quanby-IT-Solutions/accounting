// TEMPLATE: feature module for accounting.
// Placeholders: {{EntityName}} Pascal, {{entity-name}} kebab.
// Model: apps/backend/src/modules/v1/invoice-reports/invoice-reports.module.ts
//
// Register this module in apps/backend/src/modules/v1/v1.module.ts.
// No database provider: services call createDBClient() from @repo/db/client.
// IdempotencyInterceptor is global (app.module.ts); do not add it here.
import { Module } from "@nestjs/common"

import { {{EntityName}}Controller } from "./{{entity-name}}.controller"
import { {{EntityName}}Service } from "./{{entity-name}}.service"

@Module({
	controllers: [{{EntityName}}Controller],
	providers: [{{EntityName}}Service],
})
export class {{EntityName}}Module {}
