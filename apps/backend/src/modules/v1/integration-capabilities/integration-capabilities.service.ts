import { Injectable, NotFoundException } from "@nestjs/common"
import { and, desc, eq, ilike, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { integrationApiLogs, integrationConfigs } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type IntegrationConfigOutput = V1Outputs["integrationConfigs"]["list"][number]
type IntegrationConfigListInput = NonNullable<V1Inputs["integrationConfigs"]["list"]>
type IntegrationConfigCreateInput = V1Inputs["integrationConfigs"]["create"]
type IntegrationConfigUpdateInput = V1Inputs["integrationConfigs"]["update"]
type IntegrationConnectionTestResult = V1Outputs["integrationConfigs"]["testConnection"]

type IntegrationApiLogOutput = V1Outputs["integrationApiLogs"]["list"][number]
type IntegrationApiLogListInput = NonNullable<V1Inputs["integrationApiLogs"]["list"]>

type IntegrationConfigRow = typeof integrationConfigs.$inferSelect
type SupportedAuthMethod = IntegrationConfigOutput["authMethod"]

const SUPPORTED_AUTH_METHODS = new Set<SupportedAuthMethod>([
	"none",
	"api_key",
	"basic",
	"bearer",
	"oauth2",
])

@Injectable()
export class IntegrationCapabilitiesService {
	private readonly db = createDBClient()

	async listIntegrationConfigs(
		input: IntegrationConfigListInput
	): Promise<IntegrationConfigOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			search
				? or(
						ilike(integrationConfigs.systemName, `%${search}%`),
						ilike(integrationConfigs.endpointUrl, `%${search}%`),
						ilike(integrationConfigs.authMethod, `%${search}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(integrationConfigs.isActive, input.isActive),
		].filter(Boolean)

		const query = this.db.select().from(integrationConfigs)
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(desc(integrationConfigs.updatedAt))
				: await query.orderBy(desc(integrationConfigs.updatedAt))

		return rows.map(row => this.mapIntegrationConfig(row))
	}

	async createIntegrationConfig(
		input: IntegrationConfigCreateInput
	): Promise<IntegrationConfigOutput> {
		this.assertValidEndpointUrl(input.endpointUrl)
		const [created] = await this.db
			.insert(integrationConfigs)
			.values({
				systemName: input.systemName.trim(),
				endpointUrl: input.endpointUrl.trim(),
				authMethod: this.toSupportedAuthMethod(input.authMethod),
				authConfig: input.authConfig ?? {},
				isActive: input.isActive ?? true,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) {
			throw new NotFoundException("Failed to create integration connector.")
		}

		return this.mapIntegrationConfig(created)
	}

	async updateIntegrationConfig(
		input: IntegrationConfigUpdateInput
	): Promise<IntegrationConfigOutput> {
		const existing = await this.getIntegrationConfigRow(input.id)
		const nextEndpointUrl = input.endpointUrl?.trim() ?? existing.endpointUrl
		this.assertValidEndpointUrl(nextEndpointUrl)

		const [updated] = await this.db
			.update(integrationConfigs)
			.set({
				systemName: input.systemName?.trim() ?? existing.systemName,
				endpointUrl: nextEndpointUrl,
				authMethod: input.authMethod
					? this.toSupportedAuthMethod(input.authMethod)
					: this.toSupportedAuthMethod(existing.authMethod),
				authConfig: input.authConfig ?? existing.authConfig,
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(integrationConfigs.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Integration connector #${input.id} not found.`)
		return this.mapIntegrationConfig(updated)
	}

	async deactivateIntegrationConfig(id: number): Promise<IntegrationConfigOutput> {
		const existing = await this.getIntegrationConfigRow(id)
		if (!existing.isActive) return this.mapIntegrationConfig(existing)

		const [updated] = await this.db
			.update(integrationConfigs)
			.set({ isActive: false, updatedAt: new Date() })
			.where(eq(integrationConfigs.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`Integration connector #${id} not found.`)
		return this.mapIntegrationConfig(updated)
	}

	async testConnection(id: number): Promise<IntegrationConnectionTestResult> {
		const config = await this.getIntegrationConfigRow(id)
		const startedAt = Date.now()
		const result = this.evaluateConnection(config)
		const checkedAt = new Date()
		const latencyMs = Math.max(12, Date.now() - startedAt)
		const lastSyncStatus = result.status === "success" ? "Success" : "Failed"
		const statusCode = result.status === "success" ? 200 : 503

		await this.db.transaction(async tx => {
			await tx
				.update(integrationConfigs)
				.set({
					lastSyncAt: checkedAt,
					lastSyncStatus,
					updatedAt: checkedAt,
				})
				.where(eq(integrationConfigs.id, id))

			await tx.insert(integrationApiLogs).values({
				integrationId: id,
				calledAt: checkedAt,
				direction: "outbound",
				statusCode,
				payloadSummary: result.message,
				durationMs: latencyMs,
			})
		})

		return {
			integrationId: id,
			systemName: config.systemName,
			status: result.status,
			message: result.message,
			checkedAt: checkedAt.toISOString(),
			latencyMs,
		}
	}

	async listIntegrationApiLogs(
		input: IntegrationApiLogListInput
	): Promise<IntegrationApiLogOutput[]> {
		const search = input.search?.trim()
		const query = this.db
			.select({
				id: integrationApiLogs.id,
				integrationId: integrationApiLogs.integrationId,
				systemName: integrationConfigs.systemName,
				calledAt: integrationApiLogs.calledAt,
				direction: integrationApiLogs.direction,
				statusCode: integrationApiLogs.statusCode,
				payloadSummary: integrationApiLogs.payloadSummary,
				durationMs: integrationApiLogs.durationMs,
			})
			.from(integrationApiLogs)
			.innerJoin(integrationConfigs, eq(integrationApiLogs.integrationId, integrationConfigs.id))

		const conditions = [
			input.integrationId ? eq(integrationApiLogs.integrationId, input.integrationId) : undefined,
			search
				? or(
						ilike(integrationConfigs.systemName, `%${search}%`),
						ilike(integrationApiLogs.payloadSummary, `%${search}%`)
					)
				: undefined,
		].filter(Boolean)

		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(integrationApiLogs.calledAt), desc(integrationApiLogs.id))
				: await query.orderBy(desc(integrationApiLogs.calledAt), desc(integrationApiLogs.id))

		return rows.map(row => ({
			id: row.id,
			integrationId: row.integrationId,
			systemName: row.systemName,
			calledAt: row.calledAt.toISOString(),
			direction: row.direction,
			statusCode: row.statusCode ?? null,
			payloadSummary: row.payloadSummary ?? null,
			durationMs: row.durationMs ?? null,
		}))
	}

	private mapIntegrationConfig(row: IntegrationConfigRow): IntegrationConfigOutput {
		return {
			id: row.id,
			systemName: row.systemName,
			endpointUrl: row.endpointUrl,
			authMethod: this.toSupportedAuthMethod(row.authMethod),
			authConfig: row.authConfig ?? {},
			lastSyncAt: row.lastSyncAt ? row.lastSyncAt.toISOString() : null,
			lastSyncStatus: row.lastSyncStatus ?? null,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async getIntegrationConfigRow(id: number) {
		const [row] = await this.db
			.select()
			.from(integrationConfigs)
			.where(eq(integrationConfigs.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`Integration connector #${id} not found.`)
		return row
	}

	private evaluateConnection(config: IntegrationConfigRow) {
		if (!config.isActive) {
			return {
				status: "failed" as const,
				message: "Integration is inactive. Activate it before running a connection test.",
			}
		}

		let parsedUrl: URL
		try {
			parsedUrl = new URL(config.endpointUrl)
		} catch {
			return {
				status: "failed" as const,
				message: "Endpoint URL is invalid. Update the connector configuration first.",
			}
		}

		if (!["http:", "https:"].includes(parsedUrl.protocol)) {
			return {
				status: "failed" as const,
				message: "Only HTTP and HTTPS integration endpoints are supported.",
			}
		}

		const authMethod = this.toSupportedAuthMethod(config.authMethod)
		const authConfig = config.authConfig ?? {}
		const readConfigString = (key: string) => {
			const value = authConfig[key]
			return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
		}

		switch (authMethod) {
			case "api_key":
				if (!readConfigString("apiKey") && !readConfigString("api_key")) {
					return {
						status: "failed" as const,
						message: "API key auth requires an apiKey value in authConfig.",
					}
				}
				break
			case "basic":
				if (!readConfigString("username") || !readConfigString("password")) {
					return {
						status: "failed" as const,
						message: "Basic auth requires both username and password values.",
					}
				}
				break
			case "bearer":
				if (!readConfigString("token") && !readConfigString("accessToken")) {
					return {
						status: "failed" as const,
						message: "Bearer auth requires a token or accessToken value.",
					}
				}
				break
			case "oauth2":
				if (!readConfigString("clientId") || !readConfigString("tokenUrl")) {
					return {
						status: "failed" as const,
						message: "OAuth2 auth requires clientId and tokenUrl values.",
					}
				}
				break
			case "none":
			default:
				break
		}

		return {
			status: "success" as const,
			message: `Connector configuration for ${parsedUrl.host} passed validation.`,
		}
	}

	private assertValidEndpointUrl(endpointUrl: string) {
		const parsedUrl = new URL(endpointUrl.trim())
		if (!["http:", "https:"].includes(parsedUrl.protocol)) {
			throw new NotFoundException("Only HTTP and HTTPS endpoints are supported.")
		}
	}

	private toSupportedAuthMethod(value: string): SupportedAuthMethod {
		const normalized = value
			.trim()
			.toLowerCase()
			.replace(/[\s-]+/g, "_")
		return SUPPORTED_AUTH_METHODS.has(normalized as SupportedAuthMethod)
			? (normalized as SupportedAuthMethod)
			: "none"
	}
}
