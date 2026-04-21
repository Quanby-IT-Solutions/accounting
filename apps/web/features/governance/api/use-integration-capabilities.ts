"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type IntegrationConfig = V1Outputs["integrationConfigs"]["list"][number]
export type IntegrationApiLog = V1Outputs["integrationApiLogs"]["list"][number]
export type IntegrationConnectionTestResult = V1Outputs["integrationConfigs"]["testConnection"]

export type IntegrationConfigListInput = V1Inputs["integrationConfigs"]["list"]
export type IntegrationConfigCreateInput = V1Inputs["integrationConfigs"]["create"]
export type IntegrationConfigUpdateInput = V1Inputs["integrationConfigs"]["update"]
export type IntegrationApiLogListInput = V1Inputs["integrationApiLogs"]["list"]

async function invalidateIntegrationCapabilityQueries(
	queryClient: ReturnType<typeof useQueryClient>
) {
	await Promise.all([
		queryClient.invalidateQueries({ queryKey: orpc.integrationConfigs.key() }),
		queryClient.invalidateQueries({ queryKey: orpc.integrationApiLogs.key() }),
	])
}

export function useIntegrationConfigsQuery(input?: IntegrationConfigListInput, enabled = true) {
	return useQuery(
		orpc.integrationConfigs.list.queryOptions({
			input: input ?? {},
			staleTime: 60 * 1000,
			enabled,
		})
	)
}

export function useCreateIntegrationConfigMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.integrationConfigs.create.mutationOptions({
			onSuccess: async () => invalidateIntegrationCapabilityQueries(queryClient),
		})
	)
}

export function useUpdateIntegrationConfigMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.integrationConfigs.update.mutationOptions({
			onSuccess: async () => invalidateIntegrationCapabilityQueries(queryClient),
		})
	)
}

export function useDeactivateIntegrationConfigMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.integrationConfigs.deactivate.mutationOptions({
			onSuccess: async () => invalidateIntegrationCapabilityQueries(queryClient),
		})
	)
}

export function useTestIntegrationConnectionMutation() {
	const queryClient = useQueryClient()
	return useMutation(
		orpc.integrationConfigs.testConnection.mutationOptions({
			onSuccess: async () => invalidateIntegrationCapabilityQueries(queryClient),
		})
	)
}

export function useIntegrationApiLogsQuery(input?: IntegrationApiLogListInput, enabled = true) {
	return useQuery(
		orpc.integrationApiLogs.list.queryOptions({
			input: input ?? {},
			staleTime: 30 * 1000,
			enabled,
		})
	)
}
