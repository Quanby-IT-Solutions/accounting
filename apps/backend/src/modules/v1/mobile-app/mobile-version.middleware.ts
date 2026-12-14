import { Injectable, type NestMiddleware } from "@nestjs/common"
import type { NextFunction, Request, Response } from "express"

import { env } from "@/config/env.config"

import { requiredUpdate, resolveMobileMinVersions, type MobileMinVersions } from "./mobile-version"

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

/** HTTP 426 Upgrade Required. */
export const APP_UPDATE_REQUIRED_STATUS = 426

/**
 * REL-8: refuses writes from a mobile build below the configured minimum.
 * Reads always pass, so an old build can still show what it has and learn
 * the minimum from GET /mobile/app-info. Requests without `X-App-Platform`
 * (the web app) are never checked.
 */
export function mobileVersionHandler(minimums: MobileMinVersions) {
	return (request: Request, response: Response, next: NextFunction) => {
		if (READ_METHODS.has(request.method.toUpperCase())) return next()
		const update = requiredUpdate(
			minimums,
			request.headers["x-app-platform"],
			request.headers["x-app-version"]
		)
		if (!update) return next()
		response.status(APP_UPDATE_REQUIRED_STATUS).json({
			success: false,
			error: {
				code: "APP_UPDATE_REQUIRED",
				message: `This version of the app is no longer supported. Update to ${update.minimumVersion} or later.`,
				details: { platform: update.platform, minimumVersion: update.minimumVersion },
			},
			timestamp: new Date().toISOString(),
		})
	}
}

@Injectable()
export class MobileVersionMiddleware implements NestMiddleware {
	// No constructor parameters: Nest would try to inject them.
	private readonly handle = mobileVersionHandler(resolveMobileMinVersions(env))

	use(request: Request, response: Response, next: NextFunction) {
		this.handle(request, response, next)
	}
}
