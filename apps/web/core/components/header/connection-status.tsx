"use client"

import { useSyncExternalStore } from "react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { Button } from "@/core/components/ui/button"
import {
	Popover,
	PopoverContent,
	PopoverDescription,
	PopoverTitle,
	PopoverTrigger,
} from "@/core/components/ui/popover"
import {
	getRealtimeConnectionState,
	subscribeRealtimeConnectionState,
} from "@/services/realtime/socket-client"
import { OfflineDeviceQueue } from "@/features/offline/components/offline-device-queue"
import { useOfflineWorkspace } from "@/features/offline/components/offline-provider"

import styles from "./connection-status.module.css"

function subscribeToConnectionChanges(onChange: () => void) {
	window.addEventListener("online", onChange)
	window.addEventListener("offline", onChange)
	return () => {
		window.removeEventListener("online", onChange)
		window.removeEventListener("offline", onChange)
	}
}

function getConnectionSnapshot() {
	return navigator.onLine
}

function getServerSnapshot() {
	return null
}

function getRealtimeServerSnapshot() {
	return "idle" as const
}

export function ConnectionStatus() {
	const offline = useOfflineWorkspace()
	const pathname = usePathname()
	const realtime = useSyncExternalStore(
		subscribeRealtimeConnectionState,
		getRealtimeConnectionState,
		getRealtimeServerSnapshot
	)
	const online = useSyncExternalStore(
		subscribeToConnectionChanges,
		getConnectionSnapshot,
		getServerSnapshot
	)
	const state = online === null ? "checking" : online ? "online" : "offline"
	const label = online === null ? "Checking" : online ? "Online" : "Offline"
	const description =
		online === null
			? "Checking network connection."
			: online
				? "Network connection available."
				: "No network connection. This workspace stays open. Drafts are saved on this device until you are online."
	const pending = (offline?.state?.pending ?? 0) + (offline?.state?.failed ?? 0)
	const working = offline?.busy || offline?.state?.syncing
	const liveLabel =
		realtime === "connected"
			? "Connected"
			: realtime === "connecting" || realtime === "reconnecting"
				? "Connecting…"
				: "Disconnected"

	return (
		<Popover>
			<PopoverTrigger
				aria-label="Network connection and saved workspace"
				title={description}
				className={styles.trigger}
				data-state={state}
			>
				<span
					role="status"
					aria-label={`Connection status: ${label}`}
					aria-live="polite"
					aria-atomic="true"
					aria-busy={online === null}
					className={styles.status}
				>
					<span aria-hidden="true" className={styles.dot} />
					<span className={styles.label}>{label}</span>
				</span>
				{pending > 0 ? (
					<span className={styles.pending} aria-label={`${pending} unsynced offline invoices`}>
						{pending}
					</span>
				) : null}
			</PopoverTrigger>
			<PopoverContent
				align="end"
				className="max-h-[calc(100dvh-2rem)] w-80 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto p-4"
			>
				<div className="space-y-1">
					<PopoverTitle>Network & saved workspace</PopoverTitle>
					<PopoverDescription>
						{offline?.ready
							? "Saved copies are available on this device, including when you lose the connection."
							: "Saved copies are not ready on this device yet."}
					</PopoverDescription>
				</div>
				<dl className="grid grid-cols-2 gap-y-2 text-xs">
					<dt className="text-muted-foreground">Browser network</dt>
					<dd className="text-right">{label}</dd>
					<dt className="text-muted-foreground">Live updates</dt>
					<dd className="text-right" role="status">
						{liveLabel}
					</dd>
					<dt className="text-muted-foreground">Unsynced invoice drafts</dt>
					<dd className="text-right">{offline?.state?.pending ?? 0}</dd>
					<dt className="text-muted-foreground">Need attention</dt>
					<dd className="text-right">{offline?.state?.failed ?? 0}</dd>
				</dl>
				{offline?.error ? (
					<p role="alert" className="text-destructive text-xs">
						{offline.error}
					</p>
				) : null}
				<p className="text-muted-foreground text-xs leading-relaxed">
					Offline invoice drafts stay on this device until sync finishes. Official invoice numbers
					are assigned by the server. Reopen this app while connected to sync saved drafts.
				</p>
				<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs underline">
					{offline?.ready && pathname === "/accounting/sales-invoice" ? (
						<a href="/offline#draft-queue">Open saved workspace</a>
					) : null}
					{online ? (
						<Link href={"/accounting/offline-reconciliation" satisfies Route}>
							Open offline reconciliation
						</Link>
					) : null}
				</div>
				<OfflineDeviceQueue compact />
				<div className="grid gap-2">
					<div className="grid grid-cols-2 gap-2">
						<Button
							size="sm"
							variant="outline"
							disabled={!offline || !online || working}
							onClick={() => void offline?.refresh()}
						>
							{offline?.busy && !offline.state?.syncing ? "Refreshing..." : "Refresh saved data"}
						</Button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	)
}
