"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { SETUP_FLOW_STEPS, setupStepStatus, type SetupStepKey } from "@/core/lib/setup-progress"

import { useSetupProgress } from "./setup-onboarding-context"

export function SetupStepNavigation({ disabled = false }: { disabled?: boolean }) {
	const pathname = usePathname()
	const router = useRouter()
	const { state, skipStep } = useSetupProgress()
	const [pending, setPending] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const current = SETUP_FLOW_STEPS.find(
		step => pathname === step.href || pathname.startsWith(`${step.href}/`)
	)

	async function navigate(href: string) {
		if (pending || disabled || href === pathname) return
		setPending(true)
		setError(null)
		try {
			if (current && !state.setupSteps[current.key]) await skipStep(current.key)
			router.push(href as never)
			router.refresh()
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to open this setup step.")
		} finally {
			setPending(false)
		}
	}

	return (
		<div>
			<nav
				aria-label="Setup steps"
				className="bg-background/95 dark:border-border overflow-x-auto rounded-2xl border border-slate-200 p-2 shadow-sm backdrop-blur"
			>
				<div className="grid min-w-220 grid-cols-5 gap-2">
					{SETUP_FLOW_STEPS.map((step, index) => {
						const isActive = current?.key === step.key
						const isDone = state.setupSteps[step.key]
						return (
							<Link
								key={step.key}
								href={step.href}
								aria-current={isActive ? "step" : undefined}
								aria-disabled={pending || disabled}
								onClick={event => {
									event.preventDefault()
									void navigate(step.href)
								}}
								className={`rounded-xl border px-3 py-3 text-left transition ${isActive ? "border-[#d72f35] bg-[#d72f35] text-white shadow-sm" : isDone ? "border-[#204888]/20 bg-blue-50 text-[#204888] dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200" : "dark:border-border border-slate-200 bg-white text-slate-700 hover:bg-[#204888]/5 dark:bg-slate-900 dark:text-slate-200"} ${pending || disabled ? "pointer-events-none opacity-60" : ""}`}
							>
								<div className="flex items-center gap-2">
									<span
										className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${isActive ? "bg-white text-[#d72f35]" : isDone ? "bg-[#204888] text-white" : "bg-muted text-muted-foreground"}`}
									>
										{isDone ? (
											<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" />
										) : (
											index + 1
										)}
									</span>
									<span className="truncate text-sm font-semibold">{step.label}</span>
								</div>
								<div
									className={`mt-1 truncate text-xs ${isActive ? "text-white" : "text-slate-600 dark:text-slate-300"}`}
								>
									{step.title}
								</div>
								<div
									className={`mt-1 text-[11px] ${isActive ? "text-white" : "text-slate-600 dark:text-slate-300"}`}
								>
									{setupStepStatus(state, step.key)}
								</div>
							</Link>
						)
					})}
				</div>
			</nav>
			{error ? (
				<p role="alert" className="text-destructive mt-2 text-sm">
					{error}
				</p>
			) : null}
		</div>
	)
}

export function SkipSetupStepButton({
	step,
	disabled = false,
}: {
	step: SetupStepKey
	disabled?: boolean
}) {
	const router = useRouter()
	const { skipStep, finishOnboarding } = useSetupProgress()
	const [pending, setPending] = useState(false)
	const [error, setError] = useState<string | null>(null)
	async function skip() {
		if (pending || disabled) return
		setPending(true)
		setError(null)
		try {
			await skipStep(step)
			const index = SETUP_FLOW_STEPS.findIndex(item => item.key === step)
			const next = SETUP_FLOW_STEPS[index + 1]
			if (!next) await finishOnboarding()
			router.push((next?.href ?? "/dashboard") as never)
			router.refresh()
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to skip this step.")
		} finally {
			setPending(false)
		}
	}
	return (
		<div className="flex flex-col items-start gap-1">
			<Button
				type="button"
				variant="ghost"
				disabled={disabled || pending}
				onClick={skip}
				className="text-muted-foreground hover:text-foreground"
			>
				{pending ? "Skipping..." : step === "opening" ? "Skip and open workspace" : "Skip for now"}
			</Button>
			{error ? (
				<p role="alert" className="text-destructive max-w-sm text-xs">
					{error}
				</p>
			) : null}
		</div>
	)
}
