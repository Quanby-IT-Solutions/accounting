"use client"

import { useEffect, useRef, useState } from "react"

import { cn } from "@/core/lib/utils"

const phoneQuery = "(max-width: 767px)"

/** Phone shows the list until a row is opened. Wider windows keep both panes. */
export function useReviewDetail(listId: string) {
	const [open, setOpen] = useState(false)
	const backRef = useRef<HTMLButtonElement>(null)
	const returnFocus = useRef(false)

	useEffect(() => {
		if (!window.matchMedia(phoneQuery).matches) return
		if (open) {
			backRef.current?.focus()
			return
		}
		if (!returnFocus.current) return
		returnFocus.current = false
		document
			.querySelector<HTMLButtonElement>(`#${CSS.escape(listId)} [aria-current="true"]`)
			?.focus()
	}, [listId, open])

	return {
		open,
		backRef,
		show() {
			setOpen(true)
		},
		hide() {
			returnFocus.current = true
			setOpen(false)
		},
	}
}

export function reviewSplitClass(split: boolean) {
	return cn(
		"group/split grid items-start gap-4",
		split &&
			"md:grid-cols-[minmax(0,21.5rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]"
	)
}

/** The list fills the phone; it steps aside once a record is open. */
export const reviewListClass = "group-data-[detail=open]/split:max-md:hidden"

/** One grid cell on the phone, and invisible as a box from the tablet up. */
export const reviewDetailClass =
	"max-md:hidden group-data-[detail=open]/split:max-md:flex group-data-[detail=open]/split:max-md:min-w-0 group-data-[detail=open]/split:max-md:flex-col md:contents"

/** The body scrolls inside the card so the decision buttons never cover it. */
export const reviewPanelClass =
	"@container/review bg-card flex max-h-[calc(100svh-20rem)] min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border md:max-h-[calc(100svh-14.5rem)]"

export const reviewFactsClass = "grid gap-x-8 gap-y-4 @min-[36rem]/review:grid-cols-2"

export const reviewFooterClass =
	"bg-card z-10 flex shrink-0 flex-col gap-2 rounded-b-2xl border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3 sm:px-6"

export const reviewActionClass = "h-11 w-full px-5 sm:w-auto"
