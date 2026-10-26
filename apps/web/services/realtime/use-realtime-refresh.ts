"use client"

import { useEffect, useRef } from "react"

import { subscribeWorkspaceRefresh } from "./workspace-events"

/** Refresh server snapshots without replacing in-progress editor state. */
export function useRealtimeRefresh(
	onRefresh: () => void | Promise<unknown>,
	{ enabled = true }: { enabled?: boolean } = {}
) {
	const callback = useRef(onRefresh)
	const allowed = useRef(enabled)
	const pending = useRef(false)
	const request = useRef<() => void>(() => {})
	useEffect(() => {
		callback.current = onRefresh
	}, [onRefresh])
	useEffect(() => {
		let active = true
		let running = false
		const drain = async () => {
			if (!active || running || !allowed.current || !pending.current) return
			running = true
			try {
				while (active && allowed.current && pending.current) {
					pending.current = false
					try {
						await callback.current()
					} catch (error) {
						console.error("[realtime] Refresh failed", error)
					}
				}
			} finally {
				running = false
			}
		}
		request.current = () => {
			pending.current = true
			void drain()
		}
		const unsubscribe = subscribeWorkspaceRefresh(() => request.current())
		return () => {
			active = false
			unsubscribe()
		}
	}, [])
	useEffect(() => {
		allowed.current = enabled
		if (enabled && pending.current) request.current()
	}, [enabled])
}
