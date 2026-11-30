"use client"

import { useEffect, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { officialNumbersRemaining, type DeviceOfficialBlock } from "@repo/contracts/bir-functional"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { orpc } from "@/services/orpc/client"
import {
	officialBlockStatus,
	officialDeviceId,
	readOfficialBlock,
	writeOfficialBlock,
} from "@/features/offline/lib/official-number-store"

export default function OfflineOfficialNumbersPage() {
	const schema = useQuery(orpc.einvoiceFunctional.schemaStatus.queryOptions())
	const reserve = useMutation(orpc.einvoiceFunctional.reserveOfflineBlock.mutationOptions())
	const [block, setBlock] = useState<DeviceOfficialBlock | null>(null)
	const [online, setOnline] = useState(true)
	const [branchCode, setBranchCode] = useState("00000")
	const [size, setSize] = useState("20")
	const [companyError, setCompanyError] = useState<string | null>(null)
	const [message, setMessage] = useState<string | null>(null)
	const [syncing, setSyncing] = useState(false)
	const ready = schema.data?.birFunctional === true
	const status = block ? officialBlockStatus(block) : null

	useEffect(() => {
		setBlock(readOfficialBlock())
		const sync = () => setOnline(navigator.onLine)
		sync()
		window.addEventListener("online", sync)
		window.addEventListener("offline", sync)
		return () => {
			window.removeEventListener("online", sync)
			window.removeEventListener("offline", sync)
		}
	}, [])

	useEffect(() => {
		const controller = new AbortController()
		fetch("/api/setup/module-records?module=company-profile", {
			cache: "no-store",
			signal: controller.signal,
		})
			.then(async response => (response.ok ? response.json() : null))
			.then((data: { records?: { branchCode?: string }[] } | null) => {
				const code = data?.records?.[0]?.branchCode?.trim()
				if (code && /^\d{5}$/.test(code)) setBranchCode(code)
			})
			.catch(() => {
				if (!controller.signal.aborted)
					setCompanyError("The branch code could not be loaded. 00000 will be used.")
			})
		return () => controller.abort()
	}, [])

	async function reserveBlock() {
		setMessage(null)
		if (!ready) {
			setMessage("Official number blocks need a database update. Existing invoices are unchanged.")
			return
		}
		if (!online) {
			setMessage("Connect this device before reserving official numbers.")
			return
		}
		if (block && officialNumbersRemaining(block) > 0) {
			setMessage("Use the official numbers already on this device before reserving another block.")
			return
		}
		const count = Number(size)
		if (!Number.isInteger(count) || count < 1 || count > 100) {
			setMessage("Reserve between 1 and 100 official numbers.")
			return
		}
		try {
			const saved = await reserve.mutateAsync({
				deviceId: officialDeviceId(),
				branchCode,
				documentType: "sales_invoice",
				size: count,
			})
			const next: DeviceOfficialBlock = {
				id: saved.id,
				deviceId: saved.deviceId,
				branchCode: saved.branchCode,
				documentType: saved.documentType,
				startNo: saved.startNo,
				endNo: saved.endNo,
				nextNo: saved.nextNo,
			}
			writeOfficialBlock(next)
			setBlock(next)
			setMessage(
				`Reserved official numbers ${saved.startNo} through ${saved.endNo}. Disconnect to issue them from this device.`
			)
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "The number block was not reserved.")
		}
	}

	async function syncQueued() {
		setMessage(null)
		if (!online) {
			setMessage("Connect this device to sync invoices that used reserved official numbers.")
			return
		}
		const runtime = window.qacctgOffline
		if (!runtime) {
			setMessage("Open the accounting app once while connected so this device can sync.")
			return
		}
		setSyncing(true)
		try {
			await runtime.sync(true)
			const state = await runtime.getState()
			setMessage(
				state.failed
					? `${state.failed} queued change${state.failed === 1 ? "" : "s"} need attention. ${state.pending} still waiting.`
					: state.pending
						? `${state.pending} change${state.pending === 1 ? "" : "s"} still waiting to sync.`
						: "Queued invoices were sent. Official numbers already used on this device stay used."
			)
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "Sync did not finish.")
		} finally {
			setSyncing(false)
		}
	}

	return (
		<main className="space-y-4 p-4" aria-labelledby="offline-numbers-title">
			<div className="space-y-1">
				<h1 id="offline-numbers-title" className="text-xl font-semibold">
					Offline official numbers
				</h1>
				<p className="text-muted-foreground text-sm">
					This reservation page is superseded. New offline invoices take the next number after the
					last invoice this device has synced. When you reconnect, the server orders those invoices
					with any online invoices by the time they were created and assigns the final serial. The
					number printed offline is kept. Existing reserved blocks below are not deleted.
				</p>
				<p className="text-sm">
					<a className="underline" href="/accounting/offline-reconciliation">
						Open offline invoice reconciliation
					</a>
				</p>
			</div>
			{schema.isPending ? (
				<p role="status" className="text-muted-foreground text-sm">
					Checking whether official numbering is available…
				</p>
			) : schema.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Official numbering status could not be loaded.
				</p>
			) : !ready ? (
				<p role="status" className="bg-muted text-foreground rounded-md border px-3 py-2 text-sm">
					This feature needs a database update before it can be used. Existing invoices, receipts,
					and books are unchanged.
				</p>
			) : null}
			{companyError ? (
				<p role="status" className="text-muted-foreground text-sm">
					{companyError}
				</p>
			) : null}
			<section
				className="grid gap-3 rounded-md border p-3 sm:grid-cols-3"
				aria-label="Reserve numbers"
			>
				<div className="space-y-1.5">
					<Label htmlFor="offline-branch">Branch code</Label>
					<Input id="offline-branch" value={branchCode} readOnly />
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="offline-size">Numbers to reserve</Label>
					<Input
						id="offline-size"
						inputMode="numeric"
						value={size}
						onChange={event => setSize(event.target.value)}
					/>
				</div>
				<div className="flex items-end gap-2">
					<Button
						type="button"
						onClick={() => void reserveBlock()}
						disabled={!ready || reserve.isPending}
					>
						{reserve.isPending ? "Reserving…" : "Reserve block"}
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() => void syncQueued()}
						disabled={syncing}
					>
						{syncing ? "Syncing…" : "Sync"}
					</Button>
				</div>
			</section>
			{!online ? (
				<p role="status" className="text-sm">
					This device is disconnected. Save a sales invoice to issue the next reserved official
					number. Sync after reconnecting.
				</p>
			) : (
				<p role="status" className="text-muted-foreground text-sm">
					This device is connected. Official numbers are issued from the reserved block only while
					disconnected.
				</p>
			)}
			{!block ? (
				<p role="status" className="text-muted-foreground text-sm">
					No official numbers are stored on this device yet.
				</p>
			) : (
				<section className="space-y-2" aria-live="polite">
					<p className={status?.low || status?.exhausted ? "text-destructive text-sm" : "text-sm"}>
						{status?.message} Next number {block.nextNo}. Range {block.startNo}–{block.endNo}.
					</p>
					{status?.exhausted ? (
						<p role="alert" className="text-destructive text-sm">
							New disconnected invoices are blocked until another block is reserved.
						</p>
					) : null}
					<ul className="text-sm">
						{Array.from({ length: block.endNo - block.startNo + 1 }, (_, index) => {
							const number = block.startNo + index
							const used = number < block.nextNo
							return (
								<li key={number}>
									{number} · {used ? "used on this device" : "remaining"}
								</li>
							)
						})}
					</ul>
				</section>
			)}
			{message ? (
				<p role="status" className="text-sm">
					{message}
				</p>
			) : null}
		</main>
	)
}
