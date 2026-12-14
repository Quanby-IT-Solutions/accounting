import { Module } from "@nestjs/common"
import { ORPCModule, type ORPCModuleConfig } from "@orpc/nest"
import { experimental_ZodSmartCoercionPlugin } from "@orpc/zod/zod4"
import type { Request, Response } from "express"

import { captureIdempotentResponse } from "@/common/interceptors/orpc-idempotent-response"
import { withHttpErrors } from "@/common/security/orpc-http-error"

declare module "@orpc/nest" {
	interface ORPCGlobalContext {
		request: Request
		response: Response
	}
}

@Module({
	imports: [
		ORPCModule.forRootAsync({
			useFactory: (): ORPCModuleConfig => ({
				// Every implemented module uses this boundary, including controllers
				// that do not explicitly wrap their individual service calls.
				interceptors: [({ next }) => withHttpErrors(() => next())],
				// Coerces OpenAPI path/query params (strings) to their Zod types (e.g. number),
				// so `{id}` routes defined with z.number() validate instead of failing.
				plugins: [new experimental_ZodSmartCoercionPlugin()],
				// INV-6 (AC3): keeps the answer of a keyed write for the global
				// IdempotencyInterceptor's receipt. Requests without an Idempotency-Key
				// are not touched.
				sendResponseInterceptors: [captureIdempotentResponse],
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
