"use client"

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"

import { env } from "@/env"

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
}

type StateResponse<T> = {
	found: boolean
	payload: T | null
}

function buildUrl(moduleKey: string, collectionKey: string) {
	const baseUrl = env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, "")
	return `${baseUrl}/api/v1/gam/state/${encodeURIComponent(moduleKey)}/${encodeURIComponent(collectionKey)}`
}

export function useGamCollectionState<T>({
	moduleKey,
	collectionKey,
	initialValue,
}: UseGamCollectionStateOptions<T>): UseGamCollectionStateResult<T> {
	const [value, setValueRaw] = useState<T>(initialValue)
	const [isHydrating, setIsHydrating] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const hasLocalMutationRef = useRef(false)
	const persistTimerRef = useRef<number | null>(null)

	const persist = useCallback(
		async (nextValue: T, action = "upsert") => {
			const response = await fetch(buildUrl(moduleKey, collectionKey), {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
				},
				credentials: "include",
				body: JSON.stringify({
					payload: nextValue,
					action,
				}),
			})

			if (!response.ok) {
				throw new Error(`Failed to persist ${moduleKey}/${collectionKey}`)
			}
		},
		[moduleKey, collectionKey],
	)

	const reload = useCallback(async () => {
		setIsHydrating(true)
		setError(null)

		try {
			const response = await fetch(buildUrl(moduleKey, collectionKey), {
				cache: "no-store",
				credentials: "include",
			})

			if (!response.ok) {
				throw new Error(`Failed to load ${moduleKey}/${collectionKey}`)
			}

			const body = (await response.json()) as StateResponse<T>
			if (!hasLocalMutationRef.current && body.found && body.payload !== null) {
				setValueRaw(body.payload)
			}
		} catch (fetchError) {
			setError(fetchError instanceof Error ? fetchError.message : "Unable to load persisted state")
		} finally {
			setIsHydrating(false)
		}
	}, [moduleKey, collectionKey])

	useEffect(() => {
		hasLocalMutationRef.current = false
		void reload()
	}, [reload])

	useEffect(() => {
		return () => {
			if (persistTimerRef.current !== null) {
				window.clearTimeout(persistTimerRef.current)
			}
		}
	}, [])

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
				}, 220)
				return nextValue
			})
		},
		[persist],
	)

	return {
		value,
		setValue,
		isHydrating,
		error,
		reload,
	}
}
