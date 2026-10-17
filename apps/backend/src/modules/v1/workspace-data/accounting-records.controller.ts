import {
	Body,
	Controller,
	Delete,
	Get,
	Param,
	Post,
	Res,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Response as ExpressResponse } from "express"

import * as records from "./accounting-records"

async function send(res: ExpressResponse, response: Response) {
	res.setHeader("Cache-Control", "private, no-store")
	res.setHeader("Content-Type", "application/json")
	return res.status(response.status).send(await response.text())
}

@Controller({ path: "accounting-records", version: "1" })
export class AccountingRecordsController {
	@Get(":moduleKey")
	async list(
		@Session() session: UserSession,
		@Param("moduleKey") moduleKey: string,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return send(res, await records.GET(session, moduleKey))
	}

	@Post(":moduleKey")
	async save(
		@Session() session: UserSession,
		@Param("moduleKey") moduleKey: string,
		@Body() body: unknown,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return send(
			res,
			await records.SAVE(
				session,
				moduleKey,
				new Request("http://backend/accounting-records", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				})
			)
		)
	}

	@Delete(":moduleKey")
	async remove(
		@Session() session: UserSession,
		@Param("moduleKey") moduleKey: string,
		@Body() body: unknown,
		@Res() res: ExpressResponse
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		return send(
			res,
			await records.DELETE(
				session,
				moduleKey,
				new Request("http://backend/accounting-records", {
					method: "DELETE",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				})
			)
		)
	}
}
