import { env } from "@/env"

import type { RsmiStatus } from "../components/rsmi-types"

export type BackendRsmiRecord = {
	id: number
	rsmiNo: string
	createdAt?: string | null
	entityName?: string | null
	fundCluster?: string | null
	serialNo?: string | null
	reportDate?: string | null
	totalIssuedQty?: string | null
	totalIssuedValue?: string | null
	supplyCustodianName?: string | null
	accountingStaffName?: string | null
	status?: string | null
}

export type BackendRsmiLine = {
	id: number
	lineNo: number
	risNo?: string | null
	responsibilityCenterCode?: string | null
	stockNo?: string | null
	item?: string | null
	unit?: string | null
	quantityIssued?: string | null
	unitCost?: string | null
	amount?: string | null
}

export type BackendRsmiRecapSupplyRow = {
	id: number
	lineNo: number
	stockNo?: string | null
	quantity?: string | null
}

export type BackendRsmiRecapAccountingRow = {
	id: number
	lineNo: number
	unitCost?: string | null
	totalCost?: string | null
	uacsObjectCode?: string | null
}

function buildApiBase() {
	const baseUrl = env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, "")
	const apiBase = /\/api$/i.test(baseUrl) ? baseUrl : `${baseUrl}/api`
	const apiVersion = env.NEXT_PUBLIC_API_VERSION.replace(/^\/+|\/+$/g, "")
	return `${apiBase}/${apiVersion}`
}

function buildRsmiUrl(id?: number) {
	const base = `${buildApiBase()}/report-of-supplies-and-materials-issued`
	return typeof id === "number" ? `${base}/${id}` : base
}

function buildRsmiLinesUrl(rsmiId: number, lineId?: number) {
	const base = `${buildRsmiUrl(rsmiId)}/lines`
	return typeof lineId === "number" ? `${buildRsmiUrl()}/lines/${lineId}` : base
}

function buildRsmiRecapSupplyRowsUrl(rsmiId: number, rowId?: number) {
	const base = `${buildRsmiUrl(rsmiId)}/recapitulation-supply-rows`
	return typeof rowId === "number" ? `${buildRsmiUrl()}/recapitulation-supply-rows/${rowId}` : base
}

function buildRsmiRecapAccountingRowsUrl(rsmiId: number, rowId?: number) {
	const base = `${buildRsmiUrl(rsmiId)}/recapitulation-accounting-rows`
	return typeof rowId === "number"
		? `${buildRsmiUrl()}/recapitulation-accounting-rows/${rowId}`
		: base
}

async function requestRsmi<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
	const response = await fetch(input, {
		credentials: "include",
		headers: {
			"Content-Type": "application/json",
			...(init?.headers ?? {}),
		},
		...init,
	})

	if (!response.ok) {
		throw new Error(`RSMI API request failed with status ${response.status}`)
	}

	return (await response.json()) as T
}

export const rsmiApi = {
	create: async (payload: Record<string, unknown>) => {
		return requestRsmi<BackendRsmiRecord>(buildRsmiUrl(), {
			method: "POST",
			body: JSON.stringify(payload),
		})
	},
	update: async (id: number, payload: Record<string, unknown>) => {
		return requestRsmi<BackendRsmiRecord>(buildRsmiUrl(id), {
			method: "PATCH",
			body: JSON.stringify(payload),
		})
	},
	delete: async (id: number) => {
		await requestRsmi<{ ok: boolean; id: number }>(buildRsmiUrl(id), {
			method: "DELETE",
		})
	},
	list: async () => {
		return requestRsmi<BackendRsmiRecord[]>(buildRsmiUrl(), { method: "GET" })
	},
	lines: {
		list: async (rsmiId: number) => {
			return requestRsmi<BackendRsmiLine[]>(buildRsmiLinesUrl(rsmiId), { method: "GET" })
		},
		create: async (rsmiId: number, payload: Record<string, unknown>) => {
			return requestRsmi<BackendRsmiLine>(buildRsmiLinesUrl(rsmiId), {
				method: "POST",
				body: JSON.stringify(payload),
			})
		},
		delete: async (rsmiId: number, lineId: number) => {
			await requestRsmi<{ ok: boolean; id: number }>(buildRsmiLinesUrl(rsmiId, lineId), {
				method: "DELETE",
			})
		},
	},
	recapSupply: {
		list: async (rsmiId: number) => {
			return requestRsmi<BackendRsmiRecapSupplyRow[]>(buildRsmiRecapSupplyRowsUrl(rsmiId), {
				method: "GET",
			})
		},
		create: async (rsmiId: number, payload: Record<string, unknown>) => {
			return requestRsmi<BackendRsmiRecapSupplyRow>(buildRsmiRecapSupplyRowsUrl(rsmiId), {
				method: "POST",
				body: JSON.stringify(payload),
			})
		},
		delete: async (rsmiId: number, rowId: number) => {
			await requestRsmi<{ ok: boolean; id: number }>(buildRsmiRecapSupplyRowsUrl(rsmiId, rowId), {
				method: "DELETE",
			})
		},
	},
	recapAccounting: {
		list: async (rsmiId: number) => {
			return requestRsmi<BackendRsmiRecapAccountingRow[]>(buildRsmiRecapAccountingRowsUrl(rsmiId), {
				method: "GET",
			})
		},
		create: async (rsmiId: number, payload: Record<string, unknown>) => {
			return requestRsmi<BackendRsmiRecapAccountingRow>(buildRsmiRecapAccountingRowsUrl(rsmiId), {
				method: "POST",
				body: JSON.stringify(payload),
			})
		},
		delete: async (rsmiId: number, rowId: number) => {
			await requestRsmi<{ ok: boolean; id: number }>(
				buildRsmiRecapAccountingRowsUrl(rsmiId, rowId),
				{ method: "DELETE" }
			)
		},
	},
}
