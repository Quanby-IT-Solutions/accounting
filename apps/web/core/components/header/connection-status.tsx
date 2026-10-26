"use client"

import { useSyncExternalStore } from "react"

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
import { useOfflineWorkspace } from "@/features/offline/components/offline-provider"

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
	const label = online === null ? "Checking" : online ? "Online" : "Offline"
	const description =
		online === null
			? "Checking network connection."
			: online
				? "Network connection available."
				: "No network connection. Open the offline workspace to view saved data and prepare drafts."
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
				className="border-border bg-muted/45 hover:bg-muted focus-visible:ring-ring inline-flex h-9 shrink-0 items-center gap-1 rounded-[10px] border px-2.5 transition-colors outline-none focus-visible:ring-2"
			>
				<span
					role="status"
					aria-label={`Connection status: ${label}`}
					aria-live="polite"
					aria-atomic="true"
					aria-busy={online === null}
					className={`inline-flex shrink-0 items-center justify-center gap-2 text-[11px] font-medium whitespace-nowrap ${
						online === false ? "text-red-700 dark:text-red-400" : "text-muted-foreground"
					}`}
				>
					<span
						aria-hidden="true"
						className={`size-2 shrink-0 rounded-full ${
							online === null
								? "bg-muted-foreground"
								: online
									? "bg-emerald-600 dark:bg-emerald-400"
									: "bg-red-600 dark:bg-red-400"
						}`}
					/>
					<span className="hidden sm:inline">{label}</span>
				</span>
				{pending > 0 ? (
					<span
						className="bg-muted text-muted-foreground rounded px-1 text-[10px]"
						aria-label={`${pending} unsynced drafts`}
					>
						{pending}
					</span>
				) : null}
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] gap-4 p-4">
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
					<dt className="text-muted-foreground">Pending drafts</dt>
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
					View saved records and prepare drafts offline. Posting, payments, filing, and
					reconciliation require a connection.
				</p>
				<div className="grid gap-2">
					<a
						href="/offline"
						className="bg-primary text-primary-foreground focus-visible:ring-ring flex h-8 items-center justify-center rounded-md px-3 text-xs font-medium outline-none hover:opacity-90 focus-visible:ring-2"
					>
						Open saved workspace
					</a>
					<div className="grid grid-cols-2 gap-2">
						<Button
							size="sm"
							variant="outline"
							disabled={!offline || !online || working}
							onClick={() => void offline?.sync()}
						>
							{offline?.state?.syncing ? "Syncing..." : "Sync now"}
						</Button>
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
