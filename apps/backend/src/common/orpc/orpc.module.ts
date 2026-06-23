import { Module } from "@nestjs/common"
import { ORPCModule } from "@orpc/nest"
import { experimental_ZodSmartCoercionPlugin } from "@orpc/zod/zod4"
import { Request, Response } from "express"

declare module "@orpc/nest" {
	interface ORPCGlobalContext {
		request: Request
		response: Response
	}
}

@Module({
	imports: [
		ORPCModule.forRootAsync({
			useFactory: () => ({
				// Coerces OpenAPI path/query params (strings) to their Zod types (e.g. number),
				// so `{id}` routes defined with z.number() validate instead of failing.
				plugins: [new experimental_ZodSmartCoercionPlugin()],
				context: (clientContext: object) => {
					const ctx = clientContext as { req: Request; res: Response }
					return {
						request: ctx.req,
						response: ctx.res,
					}
				},
			}),
		}),
	],
})
export class ORPCCommonModule {}
