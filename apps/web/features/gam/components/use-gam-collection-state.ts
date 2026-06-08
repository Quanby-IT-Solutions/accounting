"use client"

import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react"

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

function buildStorageKey(moduleKey: string, collectionKey: string) {
	return `quanby:${moduleKey}:${collectionKey}`
}

function readStoredValue<T>(storageKey: string, fallback: T): T {
	if (typeof window === "undefined") return fallback

	try {
		const stored = window.localStorage.getItem(storageKey)
		return stored ? (JSON.parse(stored) as T) : fallback
	} catch {
		return fallback
	}
}

function writeStoredValue<T>(storageKey: string, value: T) {
	if (typeof window === "undefined") return

	try {
		window.localStorage.setItem(storageKey, JSON.stringify(value))
	} catch {
		// Keep the UI usable even if browser storage is unavailable or full.
	}
}

function removeStoredValue(storageKey: string) {
	if (typeof window === "undefined") return

	try {
		window.localStorage.removeItem(storageKey)
	} catch {
		// Ignore storage cleanup failures; reset still updates in-memory state.
	}
}

export function useGamCollectionState<T>({
	moduleKey,
	collectionKey,
	initialValue,
}: UseGamCollectionStateOptions<T>): UseGamCollectionStateResult<T> {
	const storageKey = useMemo(() => buildStorageKey(moduleKey, collectionKey), [moduleKey, collectionKey])
	const [value, setValueRaw] = useState<T>(initialValue)
	const [isHydrating, setIsHydrating] = useState(true)

	const reload = useCallback(async () => {
		setIsHydrating(true)
		setValueRaw(readStoredValue(storageKey, initialValue))
		setIsHydrating(false)
	}, [initialValue, storageKey])

	useEffect(() => {
		void reload()
	}, [reload])

	const setValue: Dispatch<SetStateAction<T>> = useCallback(
		updater => {
			setValueRaw(previousValue => {
				const nextValue = typeof updater === "function" ? (updater as (prev: T) => T)(previousValue) : updater
				writeStoredValue(storageKey, nextValue)
				return nextValue
			})
		},
		[storageKey]
	)

	const reset = useCallback(async () => {
		removeStoredValue(storageKey)
		setValueRaw(initialValue)
	}, [initialValue, storageKey])

	return {
		value,
		setValue,
		isHydrating,
		error: null,
		reload,
		reset,
	}
}
