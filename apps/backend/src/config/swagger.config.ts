import { Logger, type INestApplication } from "@nestjs/common"
import { OpenAPIGenerator } from "@orpc/openapi"
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4"
import { apiReference } from "@scalar/nestjs-api-reference"

import { getAuth } from "@repo/auth"

import { API_VERSIONS, getVersionKeys, type VersionKey } from "@/config/api-versions.config"
import { env } from "@/config/env.config"
import { renderStrictDocsHtml } from "@/config/scalar-bundle"
import { resolveSecurityHeadersProfile } from "@/config/security-headers.config"
import { mergeBetterAuthSchema } from "@/utils/openapi"

const logger = new Logger("SwaggerConfig")

/**
 * Generate an OpenAPI document from the versioned oRPC contract
 *
 * Uses oRPC's native OpenAPIGenerator to produce a spec directly from contracts.
 * This ensures paths, summaries, descriptions, tags, and response schemas are all
 * derived from the contract definitions — no NestJS route scanning needed.
 */
async function generateOpenAPIDocument(version: VersionKey) {
	const generator = new OpenAPIGenerator({
		schemaConverters: [new ZodToJsonSchemaConverter()],
	})

	const versionConfig = API_VERSIONS[version]
	if (!versionConfig) {
		throw new Error(`API version ${version} is not registered.`)
	}
	const versionContract = versionConfig.contract as Parameters<typeof generator.generate>[0]
	const { authCookies } = await getAuth().$context

	return generator.generate(versionContract, {
		info: {
			title: `Quanby E-Invoicing API ${version}`,
			description: `Quanby E-Invoicing API documentation for version ${version}`,
			version,
		},
		servers: [{ url: `/api` }],
		security: [{ cookieAuth: [] }],
		components: {
			securitySchemes: {
				cookieAuth: {
					type: "apiKey",
					in: "cookie",
					name: authCookies.sessionToken.name,
				},
			},
		},
	})
}

/**
 * Set up Scalar docs for a specific version
 */
async function setupVersionedDocs(app: INestApplication, version: VersionKey): Promise<void> {
	const baseDoc = await generateOpenAPIDocument(version)
	const mergedDoc = await mergeBetterAuthSchema(baseDoc, version)
	const basePath = `api/${version}`

	// Serve the OpenAPI spec as JSON
	app.getHttpAdapter().get(`/${basePath}/spec.json`, (_req: unknown, res: any) => {
		res.json(mergedDoc)
	})

	// Serve Scalar API reference
	if (resolveSecurityHeadersProfile(env.SECURITY_HEADERS_PROFILE) === "strict") {
		// API-1: pinned bundle with SRI and the response nonce, allowed by the docs CSP.
		app.getHttpAdapter().get(`/${basePath}/docs`, (_req: unknown, res: any) => {
			const nonce = res.locals?.cspNonce
			if (typeof nonce !== "string") return res.status(500).json({ message: "Docs nonce missing" })
			res.type("html").send(
				renderStrictDocsHtml({
					specUrl: `/${basePath}/spec.json`,
					nonce,
					title: `Quanby E-Invoicing API ${version}`,
				})
			)
		})
	} else {
		app.use(`/${basePath}/docs`, apiReference({ url: `/${basePath}/spec.json`, theme: "none" }))
	}

	logger.log(`Documentation available at /${basePath}/spec.json and /${basePath}/docs`)
}

/**
 * Set up documentation for all registered API versions
 */
export async function setupSwagger(app: INestApplication): Promise<void> {
	// API-2: ENABLE_API_DOCS=false registers no docs or spec routes, so they 404.
	if (env.ENABLE_API_DOCS?.trim().toLowerCase() === "false") {
		logger.log("API documentation disabled (ENABLE_API_DOCS=false)")
		return
	}
	const versions = getVersionKeys()

	if (versions.length === 0) {
		logger.warn("No API versions found, skipping documentation setup")
		return
	}

	logger.log(`Setting up documentation for versions: ${versions.join(", ")}`)

	for (const version of versions) {
		await setupVersionedDocs(app, version)
	}
}
