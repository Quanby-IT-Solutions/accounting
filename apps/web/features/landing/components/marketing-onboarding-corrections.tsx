"use client"

import { useRef, useState } from "react"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

import styles from "./marketing-onboarding-corrections.module.css"

/** Opens by itself, so the sender sees what to correct before the form. */
export function CorrectionsNotice({
	subject = "application",
	items,
	note,
	onStart,
	findTarget,
}: {
	subject?: string
	items: { item: string; label: string; remark?: string }[]
	note?: string | null
	onStart: () => void
	/** The first thing to correct, once its step is on the page. */
	findTarget?: () => HTMLElement | null
}) {
	const [open, setOpen] = useState(true)
	const started = useRef(false)
	const start = useRef<HTMLButtonElement>(null)

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogContent
				className="p-6 sm:max-w-lg"
				initialFocus={start}
				finalFocus={() => {
					if (!started.current) return true
					const target = findTarget?.()
					target?.scrollIntoView({ block: "center" })
					return target ?? true
				}}
			>
				<DialogHeader>
					<span className={styles.icon} aria-hidden="true">
						<HugeiconsIcon icon={Alert02Icon} strokeWidth={1.8} />
					</span>
					<DialogTitle className="text-xl font-semibold">
						Your {subject} needs corrections
					</DialogTitle>
					<DialogDescription className="text-base">
						{items.length
							? `Our team reviewed your ${subject}. Please correct the following, then submit it again.`
							: `Our team reviewed your ${subject}. Please read the note below, then submit it again.`}
					</DialogDescription>
				</DialogHeader>
				<div className={styles.request}>
					{items.length ? (
						<ul className={styles.items}>
							{items.map(({ item, label, remark }) => (
								<li key={item}>
									<strong>{label}</strong>
									{remark ? <p>{remark}</p> : null}
								</li>
							))}
						</ul>
					) : null}
					{note ? (
						<div className={styles.note}>
							{items.length ? <strong>Note from our team</strong> : null}
							<p>{note}</p>
						</div>
					) : null}
				</div>
				<p className={styles.hint}>Your other details and documents are saved.</p>
				<Button
					ref={start}
					type="button"
					className="h-11 w-full"
					onClick={() => {
						started.current = true
						onStart()
						setOpen(false)
					}}
				>
					{items.length ? "Start correcting" : `Update my ${subject}`}
				</Button>
			</DialogContent>
		</Dialog>
	)
}
