"use client"

import { useRef, useState, type Dispatch, type SetStateAction } from "react"

import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

import type { Bir1701FormData } from "./1701-model"

type PrefillResult = V1Outputs["birForms"]["prefill"]
export type Bir1701SourceReview = NonNullable<PrefillResult["sourceReview"]>
type Load = (input: V1Inputs["birForms"]["prefill"]) => Promise<PrefillResult>

const primaryTin = (value: unknown) =>
	typeof value === "string" ? value.replace(/\D/g, "").slice(0, 9) : ""
const IDENTITY_ERROR =
	"The taxpayer TIN differs from the company supplying these books. Restore the registered TIN or prepare the return in the correct company workspace."

const IDENTITY_FIELDS = [
	"taxpayerTin",
	"taxpayerName",
	"taxpayerRdoCode",
	"registeredAddress",
	"zipCode",
	"emailAddress",
	"taxpayerContactNumber",
] as const

function leafChanges(previous: unknown, next: unknown, prefix = ""): string[] {
	if (previous && next && typeof previous === "object" && typeof next === "object") {
		return [...new Set([...Object.keys(previous), ...Object.keys(next)])].flatMap(key =>
			key === "systemPrefill"
				? []
				: leafChanges(
						(previous as Record<string, unknown>)[key],
						(next as Record<string, unknown>)[key],
						prefix ? `${prefix}.${key}` : key
					)
		)
	}
	return previous === next ? [] : [prefix]
}

function readPath(form: Bir1701FormData, path: string): unknown {
	return path
		.split(".")
		.reduce<unknown>(
			(value, key) =>
				value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined,
			form
		)
}

function writePath(form: Bir1701FormData, path: string, value: string) {
	const keys = path.split(".")
	let target = form as unknown as Record<string, unknown>
	for (const key of keys.slice(0, -1)) target = target[key] as Record<string, unknown>
	target[keys.at(-1)!] = value
}

/** New returns load current sources; saved returns retain their exact stored snapshot. */
export function useBir1701Prefill(
	initial: Bir1701FormData,
	setForm: Dispatch<SetStateAction<Bir1701FormData>>,
	load: Load
) {
	const current = useRef(initial)
	const epoch = useRef(0)
	const active = useRef(false)
	const editing = useRef(false)
	const touched = useRef(new Set<string>())
	const automatic = useRef(new Map<string, string>())
	const boundTin = useRef("")
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [periodChanged, setPeriodChanged] = useState(false)

	function update(next: Bir1701FormData) {
		current.current = next
		setForm(next)
	}

	function detachBookSource(form: Bir1701FormData) {
		const next = structuredClone(form)
		const path = "taxpayerReconciliation.netIncomePerBooks"
		if (
			!touched.current.has(path) &&
			automatic.current.has(path) &&
			readPath(next, path) === automatic.current.get(path)
		)
			writePath(next, path, "")
		automatic.current.delete(path)
		delete next.systemPrefill
		return next
	}

	async function refresh() {
		if (!active.current || editing.current) return
		const year = current.current.year
		const shortPeriod = current.current.shortPeriodReturn === "yes"
		const request = ++epoch.current
		if (!/^\d{4}$/.test(year) || Number(year) < 1900) {
			setLoading(false)
			setError("Enter a complete filing year to load company sources.")
			return
		}
		setLoading(true)
		setError(null)
		try {
			const periodStart = `${year}-01-01`,
				periodEnd = `${year}-12-31`
			const result = await load({ formType: "1701", periodStart, periodEnd })
			if (
				request !== epoch.current ||
				!active.current ||
				editing.current ||
				current.current.year !== year
			)
				return
			if (!result.supported)
				throw new Error(result.reason || "Company sources are unavailable for Form 1701.")
			const review = result.sourceReview
			if (
				!review ||
				review.filingYear !== Number(year) ||
				review.periodStart !== periodStart ||
				review.periodEnd !== periodEnd
			)
				throw new Error(
					"The company source response does not match this filing year. Reload company sources."
				)
			boundTin.current = primaryTin(result.formData.taxpayerTin)
			if (
				boundTin.current &&
				touched.current.has("taxpayerTin") &&
				primaryTin(current.current.taxpayerTin) !== boundTin.current
			) {
				update(detachBookSource(current.current))
				throw new Error(IDENTITY_ERROR)
			}
			const next = structuredClone(current.current)
			const patch: Array<[string, string]> = IDENTITY_FIELDS.flatMap(key =>
				typeof result.formData[key] === "string"
					? [[key, result.formData[key] as string] as [string, string]]
					: []
			)
			const reconciliation = result.formData.taxpayerReconciliation as
				{ netIncomePerBooks?: unknown } | undefined
			const incomePath = "taxpayerReconciliation.netIncomePerBooks"
			if (
				(review.status !== "available" || shortPeriod) &&
				!touched.current.has(incomePath) &&
				automatic.current.has(incomePath) &&
				readPath(next, incomePath) === automatic.current.get(incomePath)
			) {
				writePath(next, incomePath, "")
				automatic.current.delete(incomePath)
			}
			if (
				!shortPeriod &&
				review.status === "available" &&
				typeof reconciliation?.netIncomePerBooks === "string"
			)
				patch.push(["taxpayerReconciliation.netIncomePerBooks", reconciliation.netIncomePerBooks])
			for (const [path, value] of patch) {
				if (touched.current.has(path)) continue
				writePath(next, path, value)
				automatic.current.set(path, value)
			}
			if (shortPeriod) delete next.systemPrefill
			else next.systemPrefill = structuredClone(review)
			update(next)
		} catch (cause) {
			if (request === epoch.current && active.current && !editing.current)
				setError(cause instanceof Error ? cause.message : "Company sources could not be loaded.")
		} finally {
			if (request === epoch.current) setLoading(false)
		}
	}

	function start(form: Bir1701FormData, saved = false) {
		epoch.current++
		active.current = true
		editing.current = saved
		touched.current = new Set()
		automatic.current = new Map()
		boundTin.current = form.systemPrefill ? primaryTin(form.taxpayerTin) : ""
		setLoading(false)
		setError(null)
		setPeriodChanged(false)
		update(form)
		if (!saved) void refresh()
	}

	function change(form: Bir1701FormData) {
		for (const path of leafChanges(current.current, form)) touched.current.add(path)
		const yearChanged = form.year !== current.current.year
		const shortPeriodChanged = form.shortPeriodReturn !== current.current.shortPeriodReturn
		const tinChanged = form.taxpayerTin !== current.current.taxpayerTin
		let next = form
		if (yearChanged) setPeriodChanged(true)
		if (yearChanged && !editing.current) {
			epoch.current++
			next = structuredClone(form)
			for (const [path, value] of automatic.current) {
				if (!touched.current.has(path) && readPath(next, path) === value) writePath(next, path, "")
			}
			automatic.current.clear()
			delete next.systemPrefill
		}
		if (shortPeriodChanged && !editing.current) {
			epoch.current++
			next = structuredClone(next)
			const path = "taxpayerReconciliation.netIncomePerBooks"
			if (
				!touched.current.has(path) &&
				automatic.current.has(path) &&
				readPath(next, path) === automatic.current.get(path)
			)
				writePath(next, path, "")
			automatic.current.delete(path)
			delete next.systemPrefill
		}
		if (tinChanged && boundTin.current) {
			if (primaryTin(form.taxpayerTin) !== boundTin.current) {
				epoch.current++
				setLoading(false)
				setError(IDENTITY_ERROR)
				next = detachBookSource(next)
			} else setError(null)
		}
		update(next)
		if (
			(yearChanged || shortPeriodChanged || (tinChanged && boundTin.current)) &&
			!editing.current &&
			(!boundTin.current || primaryTin(next.taxpayerTin) === boundTin.current)
		)
			void refresh()
	}

	function close() {
		active.current = false
		epoch.current++
		setLoading(false)
	}

	return { start, change, close, refresh, loading, error, periodChanged }
}
