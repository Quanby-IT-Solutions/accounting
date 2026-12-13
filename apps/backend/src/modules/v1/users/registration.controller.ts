import { Body, Controller, Header, HttpCode, HttpStatus, Post, Req } from "@nestjs/common"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import {
	RegisterAccountDto,
	ResendApplicantEmailDto,
	VerifyApplicantEmailDto,
} from "./dto/register-account.dto"
import { UsersService } from "./users.service"

@Controller({ path: "registration", version: "1" })
export class RegistrationController {
	constructor(private readonly usersService: UsersService) {}

	@AllowAnonymous()
	@Post()
	@Header("Cache-Control", "no-store")
	register(@Body() input: RegisterAccountDto, @Req() request: Request) {
		return this.usersService.registerApplicant(
			input,
			request.ip ?? request.socket.remoteAddress ?? "unknown"
		)
	}

	@AllowAnonymous()
	@Post("verify")
	@HttpCode(HttpStatus.OK)
	@Header("Cache-Control", "no-store")
	verify(@Body() input: VerifyApplicantEmailDto, @Req() request: Request) {
		return this.usersService.verifyApplicantEmail(
			input,
			request.ip ?? request.socket.remoteAddress ?? "unknown"
		)
	}

	@AllowAnonymous()
	@Post("resend")
	@HttpCode(HttpStatus.OK)
	@Header("Cache-Control", "no-store")
	resend(@Body() input: ResendApplicantEmailDto, @Req() request: Request) {
		return this.usersService.resendApplicantEmail(
			input.email,
			request.ip ?? request.socket.remoteAddress ?? "unknown"
		)
	}
}
