"use client"

import { useRef, useState } from "react"
import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import { HelpCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"

import { readTourProgress, saveTourProgress, tourProgressKey } from "../lib/tour-progress"
import type { PageTourDefinition } from "../lib/tour-types"

const PageTourViewer = dynamic(
	() => import("./page-tour-viewer").then(module => module.PageTourViewer),
	{ ssr: false }
)

type LauncherProps = { userId: string; companyId: string | null; floating?: boolean }

export function PageTourLauncher(props: LauncherProps) {
	const pathname = usePathname()
	return (
		<RouteTourLauncher
			key={tourProgressKey(props.userId, props.companyId, pathname)}
			pathname={pathname}
			{...props}
		/>
	)
}

function RouteTourLauncher({
	userId,
	companyId,
	floating = false,
	pathname,
}: LauncherProps & { pathname: string }) {
	const [tour, setTour] = useState<PageTourDefinition | null>(null)
	const [initialStep, setInitialStep] = useState(0)
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState("")
	const launcher = useRef<HTMLButtonElement>(null)
	const requestId = useRef(0)
	const progressKey = tourProgressKey(userId, companyId, pathname)

	async function startTour() {
		if (loading) return
		const request = ++requestId.current
		setLoading(true)
		setError("")
		try {
			const { getPageTour } = await import("../lib/tour-catalog")
			if (request !== requestId.current) return
			const definition = getPageTour(pathname)
			if (!definition) {
				setError("A tour is not available for this page.")
				return
			}
			const saved = readTourProgress(progressKey)
			setInitialStep(
				saved && !saved.complete ? Math.min(saved.step, definition.steps.length - 1) : 0
			)
			setTour(definition)
		} catch {
			if (request === requestId.current)
				setError("The tour could not load. Check your connection and try again.")
		} finally {
			if (request === requestId.current) setLoading(false)
		}
	}

	function closeTour() {
		setTour(null)
		requestId.current++
		requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }))
	}

	return (
		<>
			<div className={floating ? "fixed top-4 right-4 z-40" : "relative"}>
				<Button
					ref={launcher}
					type="button"
					variant={floating ? "outline" : "ghost"}
					size="sm"
					aria-label="Take a tour"
					aria-haspopup="dialog"
					aria-expanded={Boolean(tour)}
					title="Take a tour of this page"
					aria-busy={loading}
					disabled={loading}
					onClick={() => void startTour()}
					className="gap-2"
					data-tour-launcher=""
				>
					<HugeiconsIcon icon={HelpCircleIcon} className="size-4" aria-hidden="true" />
					<span className={floating ? "" : "hidden lg:inline"}>
						{loading ? "Loading tour…" : "Take a tour"}
					</span>
				</Button>
				{error ? (
					<p
						role="alert"
						className="bg-popover text-popover-foreground absolute top-full right-0 mt-2 w-64 rounded-lg border p-3 text-xs shadow-sm"
					>
						{error}
					</p>
				) : null}
			</div>
			{tour ? (
				<PageTourViewer
					key={tour.id}
					tour={tour}
					initialStep={initialStep}
					onProgress={step => saveTourProgress(progressKey, step)}
					onComplete={() => saveTourProgress(progressKey, 0, true)}
					onClose={closeTour}
				/>
			) : null}
		</>
	)
}
