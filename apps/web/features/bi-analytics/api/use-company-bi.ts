"use client"

import { useEffect, useMemo, useSyncExternalStore } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	CompanyBiDefinitionResponseSchema,
	CompanyBiExportResponseSchema,
	CompanyBiRecordsResponseSchema,
	CompanyBiSnapshotSchema,
	type CompanyBiDefinitionResponse,
	type CompanyBiExportInput,
	type CompanyBiFilters,
	type CompanyBiRecordsQuery,
	type CompanyBiSnapshot,
} from "@repo/contracts/company-bi"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"

import { createCompanyBiEditorStore } from "../lib/company-bi-editor-store"

type Identity = { userId: string; companyId: string | null }
const base = "/api/v1/bi-analytics/company-dashboard"
const keys = (identity: Identity | null) =>
	["company-bi", identity?.userId, identity?.companyId] as const

export class CompanyBiRequestError extends Error {
	constructor(
		message: string,
		public readonly status: number
	) {
		super(message)
		this.name = "CompanyBiRequestError"
	}
}

async function request(
	identity: Identity | null,
	path: string,
	options: { query?: object; method?: string; body?: unknown; signal?: AbortSignal } = {}
) {
	if (!identity?.companyId) throw new CompanyBiRequestError("A company workspace is required.", 403)
	const query = new URLSearchParams()
	for (const [key, value] of Object.entries(options.query ?? {})) {
		if (value !== undefined && value !== null && value !== "") query.set(key, String(value))
	}
	const response = await fetch(`${base}/${path}${query.size ? `?${query}` : ""}`, {
		method: options.method ?? "GET",
		credentials: "same-origin",
		cache: "no-store",
		signal: options.signal,
		headers: {
			"Accept": "application/json",
			"Content-Type": "application/json",
			"x-workspace-company-id": identity.companyId,
			"x-workspace-user-id": identity.userId,
		},
		...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
	})
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok)
		throw new CompanyBiRequestError(
			getApiErrorMessage(payload, "Unable to load company analytics."),
			response.status
		)
	return payload && typeof payload === "object" && "data" in payload ? payload.data : payload
}

const retry = (count: number, error: unknown) =>
	!(error instanceof CompanyBiRequestError && [400, 401, 403, 404, 409].includes(error.status)) &&
	count < 2

export function useCompanyBiDefinition() {
	const workspace = useRealtimeWorkspace()
	return useQuery({
		queryKey: [...keys(workspace), "definition"],
		enabled: Boolean(workspace?.companyId),
		queryFn: async ({ signal }) =>
			CompanyBiDefinitionResponseSchema.parse(await request(workspace, "definition", { signal })),
		staleTime: 30_000,
		retry,
	})
}

export function useCompanyBiData(filters: CompanyBiFilters) {
	const workspace = useRealtimeWorkspace()
	const client = useQueryClient()
	const query = useQuery({
		queryKey: [...keys(workspace), "data", filters],
		enabled:
			Boolean(workspace?.companyId) &&
			Boolean(filters.dateFrom && filters.dateTo && filters.dateFrom <= filters.dateTo),
		queryFn: async ({ signal }) =>
			CompanyBiSnapshotSchema.parse(await request(workspace, "data", { query: filters, signal })),
		staleTime: 30_000,
		retry,
	})
	// Keep only company-bound branch choices during filter loading. Metrics themselves
	// have no placeholder, so a new filter cannot present old values as its result.
	const cached = client
		.getQueriesData<CompanyBiSnapshot>({ queryKey: [...keys(workspace), "data"] })
		.map(([, snapshot]) => snapshot)
		.filter((snapshot): snapshot is CompanyBiSnapshot => Boolean(snapshot))
		.sort((left, right) => right.generatedAt.localeCompare(left.generatedAt))[0]
	return {
		data: query.data,
		error: query.error,
		isPending: query.isPending,
		isFetching: query.isFetching,
		refetch: query.refetch,
		branches: query.data?.branches ?? cached?.branches ?? [],
	}
}

export function useCompanyBiRecords(input: CompanyBiRecordsQuery | null) {
	const workspace = useRealtimeWorkspace()
	return useQuery({
		queryKey: [...keys(workspace), "records", input],
		enabled: Boolean(workspace?.companyId && input),
		queryFn: async ({ signal }) =>
			CompanyBiRecordsResponseSchema.parse(
				await request(workspace, "records", { query: input ?? {}, signal })
			),
		staleTime: 15_000,
		retry,
	})
}

export function useCompanyBiExport() {
	const workspace = useRealtimeWorkspace()
	return useMutation({
		mutationKey: [...keys(workspace), "export"],
		mutationFn: async (input: CompanyBiExportInput) =>
			CompanyBiExportResponseSchema.parse(
				await request(workspace, "export", { method: "POST", body: input })
			),
		meta: { toast: { silent: true } },
	})
}

export function useCompanyBiEditor(remote: CompanyBiDefinitionResponse | undefined) {
	const workspace = useRealtimeWorkspace()
	const userId = workspace?.userId
	const companyId = workspace?.companyId
	const client = useQueryClient()
	const store = useMemo(() => {
		const identity = userId ? { userId, companyId: companyId ?? null } : null
		return createCompanyBiEditorStore({
			load: async () =>
				CompanyBiDefinitionResponseSchema.parse(await request(identity, "definition")),
			save: async (definition, expectedRevision) =>
				CompanyBiDefinitionResponseSchema.parse(
					await request(identity, "definition", {
						method: "PUT",
						body: { definition, expectedRevision },
					})
				),
			onConfirmed: response => {
				client.setQueryData([...keys(identity), "definition"], response)
			},
		})
	}, [userId, companyId, client])
	const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
	useEffect(() => {
		store.setActive(true)
		return () => store.setActive(false)
	}, [store])
	useEffect(() => {
		if (remote) store.receive(remote)
	}, [store, remote])
	return {
		...state,
		revision: state.committedRevision,
		commit: store.commit,
		retry: store.retry,
		discard: store.discard,
		reload: store.reload,
	}
}
