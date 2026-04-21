import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateIntegrationConfigSchema,
	IntegrationApiLogSchema,
	IntegrationConfigIdSchema,
	IntegrationConfigSchema,
	IntegrationConnectionTestResultSchema,
	ListIntegrationApiLogsSchema,
	ListIntegrationConfigsSchema,
	UpdateIntegrationConfigSchema,
} from "./integration-capabilities.schema.js"

const INTEGRATIONS_TAG = "Integration Capabilities"

export const integrationConfigsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/integrations/configs",
			summary: "List integration connectors",
			tags: [INTEGRATIONS_TAG],
		})
		.input(ListIntegrationConfigsSchema.optional())
		.output(z.array(IntegrationConfigSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/integrations/configs",
			summary: "Create integration connector",
			tags: [INTEGRATIONS_TAG],
		})
		.input(CreateIntegrationConfigSchema)
		.output(IntegrationConfigSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/integrations/configs/{id}",
			summary: "Update integration connector",
			tags: [INTEGRATIONS_TAG],
		})
		.input(UpdateIntegrationConfigSchema)
		.output(IntegrationConfigSchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/integrations/configs/{id}/deactivate",
			summary: "Deactivate integration connector",
			tags: [INTEGRATIONS_TAG],
		})
		.input(IntegrationConfigIdSchema)
		.output(IntegrationConfigSchema),
	testConnection: oc
		.route({
			method: "POST",
			path: "/integrations/configs/{id}/test-connection",
			summary: "Run integration connection test",
			tags: [INTEGRATIONS_TAG],
		})
		.input(IntegrationConfigIdSchema)
		.output(IntegrationConnectionTestResultSchema),
} as const

export const integrationApiLogsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/integrations/api-logs",
			summary: "List integration API logs",
			tags: [INTEGRATIONS_TAG],
		})
		.input(ListIntegrationApiLogsSchema.optional())
		.output(z.array(IntegrationApiLogSchema)),
} as const
