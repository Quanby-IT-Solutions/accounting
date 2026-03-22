"use client"

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"

import { env } from "@/env"
import {
	onRealtimeCollectionUpdated,
	subscribeRealtimeCollections,
} from "@/services/realtime/socket-client"

type UseGamCollectionStateOptions<T> = {
	moduleKey: string
	collectionKey: string
	initialValue: T
}

type UseGamCollectionStateResult<T> = {
	value: T
	setValue: Dispatch<SetStateAction<T>>
	isHydrating: boolean
	error: string | null
	reload: () => Promise<void>
	reset: () => Promise<void>
}

type StateResponse<T> = {
	found: boolean
	payload: T | null
}

const ONE_MINUTE_MS = 60 * 1000

function getDbOnlyInitialValue<T>(initialValue: T): T {
	if (Array.isArray(initialValue)) {
		return [] as unknown as T
	}
	return initialValue
}

function buildApiBase() {
	const baseUrl = env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, "")
	const apiBase = /\/api$/i.test(baseUrl) ? baseUrl : `${baseUrl}/api`
	const apiVersion = env.NEXT_PUBLIC_API_VERSION.replace(/^\/+|\/+$/g, "")
	return `${apiBase}/${apiVersion}`
}

function buildPagesUrl(moduleKey: string, collectionKey: string) {
	const apiBase = buildApiBase()
	const modulePath = encodeURIComponent(moduleKey)
	const collection = encodeURIComponent(collectionKey)
	return `${apiBase}/pages/${modulePath}?collection=${collection}`
}

function buildLegacyUrl(moduleKey: string, collectionKey: string) {
	const apiBase = buildApiBase()
	const modulePath = encodeURIComponent(moduleKey)
	const collectionPath = encodeURIComponent(collectionKey)
	return `${apiBase}/gam/state/${modulePath}/${collectionPath}`
}

async function fetchWithFallback(
	moduleKey: string,
	collectionKey: string,
	init: RequestInit,
	primaryBody?: unknown,
	legacyBody?: unknown,
) {
	const headers = {
		...(init.headers ?? {}),
	} as Record<string, string>

	const primaryInit: RequestInit = {
		...init,
		headers,
		body: primaryBody !== undefined ? JSON.stringify(primaryBody) : init.body,
	}

	try {
		const primaryResponse = await fetch(buildPagesUrl(moduleKey, collectionKey), primaryInit)
		if (primaryResponse.ok) return primaryResponse
		if (![404, 405].includes(primaryResponse.status)) return primaryResponse
	} catch {
		// Fall back to legacy endpoint if page endpoint is unreachable.
	}

	const fallbackInit: RequestInit = {
		...init,
		headers,
		body: legacyBody !== undefined ? JSON.stringify(legacyBody) : init.body,
	}

	return fetch(buildLegacyUrl(moduleKey, collectionKey), fallbackInit)
}

export function useGamCollectionState<T>({
	moduleKey,
	collectionKey,
	initialValue,
}: UseGamCollectionStateOptions<T>): UseGamCollectionStateResult<T> {
	const [value, setValueRaw] = useState<T>(() => getDbOnlyInitialValue(initialValue))
	const [isHydrating, setIsHydrating] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const hasLocalMutationRef = useRef(false)
	const persistTimerRef = useRef<number | null>(null)
	const realtimeReloadTimerRef = useRef<number | null>(null)
	const initialValueRef = useRef(initialValue)

	const persist = useCallback(
		async (nextValue: T, action = "upsert") => {
			const response = await fetchWithFallback(
				moduleKey,
				collectionKey,
				{
					method: "PUT",
					headers: {
						"Content-Type": "application/json",
					},
					credentials: "include",
				},
				{
					collectionKey,
					payload: nextValue,
					action,
				},
				{
					payload: nextValue,
					action,
				},
			)

			if (!response.ok) {
				throw new Error(`Failed to persist ${moduleKey}/${collectionKey}`)
			}
		},
		[moduleKey, collectionKey],
	)

	const reloadInternal = useCallback(
		async (background = false) => {
			if (!background) {
				setIsHydrating(true)
			}
			setError(null)

			try {
				const response = await fetchWithFallback(moduleKey, collectionKey, {
					method: "GET",
					cache: "no-store",
					credentials: "include",
				})

				if (!response.ok) {
					throw new Error(`Failed to load ${moduleKey}/${collectionKey}`)
				}

				const body = (await response.json()) as StateResponse<T>
				if (!hasLocalMutationRef.current) {
					if (body.found && body.payload !== null) {
						setValueRaw(body.payload)
					} else {
						setValueRaw(getDbOnlyInitialValue(initialValueRef.current))
					}
				}
			} catch (fetchError) {
				setError(fetchError instanceof Error ? fetchError.message : "Unable to load persisted state")
			} finally {
				if (!background) {
					setIsHydrating(false)
				}
			}
		},
		[moduleKey, collectionKey],
	)

	const reload = useCallback(async () => {
		await reloadInternal(false)
	}, [reloadInternal])

	useEffect(() => {
		initialValueRef.current = initialValue
	}, [initialValue])

	useEffect(() => {
		hasLocalMutationRef.current = false
		void reloadInternal(false)
	}, [reloadInternal])

	useEffect(() => {
		const timer = window.setInterval(() => {
			void reloadInternal(true)
		}, ONE_MINUTE_MS)

		return () => {
			window.clearInterval(timer)
		}
	}, [reloadInternal])

	useEffect(() => {
		return () => {
			if (persistTimerRef.current !== null) {
				window.clearTimeout(persistTimerRef.current)
			}
			if (realtimeReloadTimerRef.current !== null) {
				window.clearTimeout(realtimeReloadTimerRef.current)
			}
		}
	}, [])

	useEffect(() => {
		const unsubscribeCollection = subscribeRealtimeCollections([{ moduleKey, collectionKey }])
		const unsubscribeEvent = onRealtimeCollectionUpdated(event => {
			if (event.moduleKey !== moduleKey || event.collectionKey !== collectionKey) return
			if (hasLocalMutationRef.current) return

			if (realtimeReloadTimerRef.current !== null) {
				window.clearTimeout(realtimeReloadTimerRef.current)
			}

			realtimeReloadTimerRef.current = window.setTimeout(() => {
				void reloadInternal(true)
			}, 120)
		})

		return () => {
			unsubscribeCollection()
			unsubscribeEvent()
		}
	}, [moduleKey, collectionKey, reloadInternal])

	const setValue: Dispatch<SetStateAction<T>> = useCallback(
		updater => {
			hasLocalMutationRef.current = true
			setValueRaw(previousValue => {
				const nextValue = typeof updater === "function" ? (updater as (prev: T) => T)(previousValue) : updater
				if (persistTimerRef.current !== null) {
					window.clearTimeout(persistTimerRef.current)
				}
				persistTimerRef.current = window.setTimeout(() => {
					void persist(nextValue)
						.then(() => {
							hasLocalMutationRef.current = false
						})
						.catch(persistError => {
							setError(
								persistError instanceof Error
									? persistError.message
									: `Failed to persist ${moduleKey}/${collectionKey}`
							)
						})
				}, 220)
				return nextValue
			})
		},
		[persist, moduleKey, collectionKey],
	)

	const reset = useCallback(async () => {
		setError(null)
		const response = await fetchWithFallback(
			moduleKey,
			collectionKey,
			{
				method: "DELETE",
				headers: {
					"Content-Type": "application/json",
				},
				credentials: "include",
			},
			{
				collectionKey,
				action: "delete",
				description: "Collection reset from UI",
			},
			{
				action: "delete",
				description: "Collection reset from UI",
			},
		)

		if (!response.ok) {
			throw new Error(`Failed to reset ${moduleKey}/${collectionKey}`)
		}

		hasLocalMutationRef.current = false
		setValueRaw(getDbOnlyInitialValue(initialValueRef.current))
	}, [collectionKey, moduleKey])

	return {
		value,
		setValue,
		isHydrating,
		error,
		reload,
		reset,
	}
}
