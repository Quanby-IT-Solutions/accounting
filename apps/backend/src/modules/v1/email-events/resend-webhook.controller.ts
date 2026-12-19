import {
	Controller,
	Headers,
	HttpCode,
	Logger,
	NotFoundException,
	Post,
	Req,
	UnauthorizedException,
} from "@nestjs/common"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"
import type { Request } from "express"

import { env } from "@/config/env.config"

import { verifyResendWebhook } from "./resend-webhook-signature"
import { ResendWebhookService } from "./resend-webhook.service"

/**
 * Resend's delivery events (delivered, opened, bounced, ...) for buyer invoice emails.
 * Public, because Resend calls it; only a body signed with RESEND_WEBHOOK_SECRET is read.
 * With the secret unset the route answers 404, as before it existed.
 */
@Controller({ path: "webhooks", version: "1" })
export class ResendWebhookController {
	private readonly logger = new Logger(ResendWebhookController.name)

	constructor(private readonly service: ResendWebhookService) {}

	@AllowAnonymous()
	@Post("resend")
	@HttpCode(200)
	async receive(
		@Req() request: Request & { rawBody?: Buffer },
		@Headers("svix-id") id: string | undefined,
		@Headers("svix-timestamp") timestamp: string | undefined,
		@Headers("svix-signature") signature: string | undefined
	) {
		const secret = env.RESEND_WEBHOOK_SECRET?.trim()
		if (!secret) throw new NotFoundException()
		const raw = request.rawBody
		if (!raw || !verifyResendWebhook(secret, { id, timestamp, signature }, raw))
			throw new UnauthorizedException("Invalid webhook signature")
		try {
			const result = await this.service.record(request.body, id!)
			return { received: true, result }
		} catch {
			// Logged without the payload: it holds the buyer's email address.
			this.logger.error("Recording an email provider event failed")
			throw new Error("Recording the email event failed")
		}
	}
}
