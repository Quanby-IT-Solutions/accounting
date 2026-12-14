import { HttpException, Logger, type INestApplication } from "@nestjs/common"
import type { IncomingMessage, ServerResponse } from "http"
import { APIError } from "better-auth/api"
import { fromNodeHeaders, toNodeHandler } from "better-auth/node"

import { AUTH_BASE_PATH, getAuth } from "@repo/auth"

import { requireCurrentActor } from "@/common/security/actor-policy"
import { getVersionKeys } from "@/config/api-versions.config"
import { generateBetterAuthSchema } from "@/utils/openapi"

const logger = new Logger("BetterAuthConfig")

interface JsonResponse {
	json: (body: Record<string, unknown>) => void
}

/**
 * Creates middleware that routes versioned auth paths to Better Auth
 *
 * Rewrites URLs like /api/v1/auth/ok -> /auth/ok before passing to Better Auth handler.
 * This allows the same Better Auth instance to handle all API versions.
 */
function createAuthMiddleware(versionedAuthPaths: string[]) {
	const auth = getAuth()
	const handler = toNodeHandler(auth)

	return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
		const url = req.url ?? ""
		const matchedPath = versionedAuthPaths.find(
			path => url === path || url.startsWith(`${path}/`) || url.startsWith(`${path}?`)
		)

		if (matchedPath) {
			const path = url.slice(matchedPath.length).split("?")[0]
			if (path === "/providers" && req.method === "GET") {
				res.setHeader("Content-Type", "application/json")
				res.setHeader("Cache-Control", "no-store")
				const google = auth.options.socialProviders?.google
				res.end(
					JSON.stringify({ google: typeof google === "object" && google.disableSignUp === false })
				)
				return
			}
			// Login/callback creation is also checked by databaseHooks.session.create.
			const publicAuthPath =
				path?.startsWith("/sign-in/") ||
				path?.startsWith("/callback/") ||
				["/sign-out", "/ok", "/error"].includes(path ?? "")
			if (!publicAuthPath) {
				try {
					// This precheck cannot deliver renewed cookies; the HTTP handler owns renewal.
					const session = await getAuth().api.getSession({
						headers: fromNodeHeaders(req.headers),
						query: { disableRefresh: true },
					})
					if (session?.user?.id) {
						await requireCurrentActor(session.user.id, {
							allowPasswordChangeRequired: path === "/get-session",
						})
					}
				} catch (error) {
					const accountStatus =
						error instanceof HttpException
							? error.getStatus()
							: error instanceof APIError
								? error.statusCode
								: undefined
					const status = accountStatus === 401 || accountStatus === 403 ? accountStatus : 503
					res.statusCode = status
					res.setHeader("Content-Type", "application/json")
					res.setHeader("Cache-Control", "no-store")
					res.end(
						JSON.stringify({
							message:
								status === 503
									? "Session verification is temporarily unavailable. Please try again."
									: status === 403 && error instanceof HttpException
										? error.message
										: "Account or session is unavailable",
						})
					)
					return
				}
			}
			req.url = url.replace(matchedPath, AUTH_BASE_PATH)
			return handler(req, res)
		}

		next()
	}
}

/**
 * Registers OpenAPI documentation endpoint for auth routes
 */
function registerAuthOpenApiEndpoint(httpServer: any, authPath: string): void {
	// API-2: no auth OpenAPI route when ENABLE_API_DOCS=false. Read inline (and through
	// globalThis): tests load this file in a sandbox with a fixed import list and no process.
	if (globalThis.process?.env?.ENABLE_API_DOCS?.trim().toLowerCase() === "false") return
	httpServer.get(`${authPath}/open-api`, async (_: unknown, res: JsonResponse) => {
		res.json(await generateBetterAuthSchema())
	})
}

/**
 * Set up Better Auth routes for all registered API versions
 *
 * Routes are registered at /api/v1/auth/*, /api/v2/auth/*, etc.
 * All versions share the same Better Auth instance with URL rewriting.
 */
export function setupBetterAuth(app: INestApplication): void {
	const httpServer = app.getHttpAdapter().getInstance()
	const versions = getVersionKeys()
	const authPaths = versions.map(version => `/api/${version}/auth`)

	// Single middleware handles all versioned auth routes
	httpServer.use(createAuthMiddleware(authPaths))

	// Register OpenAPI endpoints for each version
	for (const authPath of authPaths) {
		registerAuthOpenApiEndpoint(httpServer, authPath)
		logger.log(`Auth routes registered at ${authPath}/*`)
	}
}
