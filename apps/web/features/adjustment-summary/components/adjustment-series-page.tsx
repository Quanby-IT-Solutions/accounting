"use client"

import { useEffect, useState } from "react"

import { ADJUSTMENT_SERIES } from "@repo/contracts/src/adjustment-series"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { authClient } from "@/services/better-auth/auth-client"

const moduleSlug = "adjustment-series"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!

type SeriesRow = {
	id: number
	documentType: string
	prefix: string
	startNo: number
	nextNo: number
	endNo: number
}

function numberValue(value: unknown) {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : 0
}

export function AdjustmentSeriesPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [rows, setRows] = useState<SeriesRow[]>([])
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const [drafts, setDrafts] = useState<Record<string, { nextNo: string; endNo: string }>>({})

	async function load() {
		setLoading(true)
		setError(null)
		try {
			const response = await fetch("/api/setup/document-series", { cache: "no-store" })
			const payload = (await response.json().catch(() => null)) as { series?: SeriesRow[] } | null
			if (!response.ok) {
				setError(getApiErrorMessage(payload, "The adjustment series could not be loaded."))
				return
			}
			const saved = (payload?.series ?? [])
				.filter(row => ADJUSTMENT_SERIES.some(series => series.seriesType === row.documentType))
				.map(row => ({
					...row,
					startNo: numberValue(row.startNo),
					nextNo: numberValue(row.nextNo),
					endNo: numberValue(row.endNo),
				}))
			setRows(saved)
			setDrafts(
				Object.fromEntries(
					ADJUSTMENT_SERIES.map(series => {
						const current = saved.find(row => row.documentType === series.seriesType)
						return [
							series.seriesType,
							{
								nextNo: String(current?.nextNo ?? 1),
								endNo: String(current?.endNo ?? 999999),
							},
						]
					})
				)
			)
		} catch {
			setError("The adjustment series could not be loaded.")
		} finally {
			setLoading(false)
		}
	}

	useEffect(() => {
		if (session?.user) void load()
		// Reload when the signed-in user changes. load closes over the latest setters.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [session?.user?.id])

	if (isPending) return null
	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage title={accountingModule.title} description={accountingModule.description}>
				<p className="text-muted-foreground text-sm">
					Your role cannot configure adjustment series.
				</p>
			</PsmsModulePage>
		)
	}

	async function save(seriesType: (typeof ADJUSTMENT_SERIES)[number]["seriesType"]) {
		setError(null)
		setNotice(null)
		const series = ADJUSTMENT_SERIES.find(item => item.seriesType === seriesType)!
		const draft = drafts[seriesType]
		const nextNo = Number(draft?.nextNo)
		const endNo = Number(draft?.endNo)
		if (!Number.isInteger(nextNo) || !Number.isInteger(endNo) || nextNo < 1 || endNo < nextNo) {
			setError("Enter a whole-number range. The next number cannot pass the last number.")
			return
		}
		const current = rows.find(row => row.documentType === seriesType)
		const response = await fetch("/api/setup/document-series", {
			method: current ? "PATCH" : "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(
				current
					? { id: current.id, nextNo, endNo }
					: {
							documentType: seriesType,
							documentTitle: series.title,
							prefix: series.prefix,
							startNo: nextNo,
							nextNo,
							endNo,
							isPrimary: true,
							isVat: true,
						}
			),
		})
		const payload: unknown = await response.json().catch(() => null)
		if (!response.ok) {
			setError(getApiErrorMessage(payload, "The adjustment series was not saved."))
			return
		}
		setNotice(`${series.label} range saved. Issued numbers were not changed.`)
		await load()
	}

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={[
				{
					label: accountingModule.category,
					href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
				},
				{ label: accountingModule.shortTitle },
			]}
		>
			<div className="bg-card space-y-4 rounded-lg border p-4">
				<p className="text-muted-foreground text-sm">
					Each adjustment type has its own series. Prefixes such as CM-, DM-, VD-, RF-, and OS-
					are distinct from the numeric invoice series. A branch with its own series is used only
					for that branch; otherwise the company range below is used.
				</p>
				{loading ? (
					<p role="status" className="text-muted-foreground text-sm">
						Loading adjustment series…
					</p>
				) : null}
				{error ? (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				) : null}
				{notice ? (
					<p role="status" className="text-sm">
						{notice}
					</p>
				) : null}
				{!loading
					? ADJUSTMENT_SERIES.map(series => {
							const current = rows.find(row => row.documentType === series.seriesType)
							const draft = drafts[series.seriesType] ?? { nextNo: "1", endNo: "999999" }
							return (
								<section key={series.seriesType} className="space-y-3 rounded-md border p-4">
									<div>
										<h2 className="text-sm font-semibold">
											{series.label} {series.prefix}
										</h2>
										<p className="text-muted-foreground text-xs">
											{current
												? `Range ${current.startNo} through ${current.endNo}. Next unused number ${current.nextNo}.`
												: "No range is saved yet. The first issued document creates one if this is left blank."}
										</p>
									</div>
									<div className="grid gap-3 sm:grid-cols-3">
										<div className="space-y-1.5">
											<Label htmlFor={`${series.seriesType}-next`}>Next unused number</Label>
											<Input
												id={`${series.seriesType}-next`}
												inputMode="numeric"
												value={draft.nextNo}
												onChange={event =>
													setDrafts(previous => ({
														...previous,
														[series.seriesType]: { ...draft, nextNo: event.target.value },
													}))
												}
											/>
										</div>
										<div className="space-y-1.5">
											<Label htmlFor={`${series.seriesType}-end`}>Last allowed number</Label>
											<Input
												id={`${series.seriesType}-end`}
												inputMode="numeric"
												value={draft.endNo}
												onChange={event =>
													setDrafts(previous => ({
														...previous,
														[series.seriesType]: { ...draft, endNo: event.target.value },
													}))
												}
											/>
										</div>
										<div className="flex items-end">
											<Button type="button" onClick={() => void save(series.seriesType)}>
												Save {series.prefix} range
											</Button>
										</div>
									</div>
								</section>
							)
						})
					: null}
			</div>
		</PsmsModulePage>
	)
}
