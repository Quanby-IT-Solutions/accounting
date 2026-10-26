import { Body, Controller, Post, Req } from "@nestjs/common"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import { RegisterAccountDto } from "./dto/register-account.dto"
import { UsersService } from "./users.service"

@Controller({ path: "registration", version: "1" })
export class RegistrationController {
	constructor(private readonly usersService: UsersService) {}

	@AllowAnonymous()
	@Post()
	register(@Body() input: RegisterAccountDto, @Req() request: Request) {
		return this.usersService.register(
			input,
			request.ip ?? request.socket.remoteAddress ?? "unknown"
		)
	}
}
