"use client"

import { useEffect, useMemo, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { HelpCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { INVOICE_SETUP_NAVIGATION } from "@/core/components/sidebar/invoice-navigation"
import { Button } from "@/core/components/ui/button"

import { TERMS_VERSION } from "../lib/sample-terms"
import { readWelcomeProgress, saveWelcomeProgress, shouldStartTour } from "../lib/welcome-progress"
import { WorkspaceTour, type TourStep } from "./workspace-tour"
import { WorkspaceWelcome } from "./workspace-welcome"

const NAVIGATION = '[data-slot="sidebar"] [role="navigation"]'
// On a phone the sidebar is closed, so its steps point at the button that opens it.
const MENU_BUTTON = '[data-slot="sidebar-trigger"]'

const PAGE_STEPS = [
	{
		href: "/dashboard",
		title: "Your dashboard",
		body: "See what you invoiced, what was paid and what is still owed, for any period you choose.",
	},
	{
		href: "/accounting/sales-invoice",
		title: "Invoices",
		body: "Create, issue, print and send invoices here. Every invoice you issue stays in this list.",
	},
	{
		href: "/accounting/credit-memo",
		title: "Credit memos",
		body: "An issued invoice can’t be edited. To correct or refund one, make a credit memo for it here.",
	},
	{
		href: "/accounting/audit-trail",
		title: "Audit trail",
		body: "See who did what, and when. Records here can’t be changed.",
	},
]

/** Only pages this person can open are part of their tour. */
export function tourSteps(allowedRoutes: readonly string[]): TourStep[] {
	return [
		...PAGE_STEPS.filter(step => allowedRoutes.includes(step.href)).map(
			({ href, title, body }) => ({
				title,
				body,
				targets: [`${NAVIGATION} a[href="${href}"]`, MENU_BUTTON],
			})
		),
		...(INVOICE_SETUP_NAVIGATION.some(item => allowedRoutes.includes(item.href))
			? [
					{
						title: "Setup",
						body: "Change your company details, invoice design, tax codes, branches, customers and products here.",
						targets: [`${NAVIGATION} button[aria-label$=" Setup"]`, MENU_BUTTON],
					},
				]
			: []),
		{
			title: "Choose your branch",
			body: "“All branches” is for reports. Pick one branch here before you issue an invoice.",
			targets: ['[data-tour="branch"]', MENU_BUTTON],
		},
		{
			title: "Take this tour again",
			body: "Open the tour from here any time.",
			targets: ["[data-tour-launcher]"],
		},
	]
}

/** The tour button in the header, plus the welcome that follows a finished setup. */
export function PageTourLauncher({
	userId,
	companyId,
	accountCreatedAt,
	allowedRoutes,
}: {
	userId: string
	companyId: string | null
	accountCreatedAt: string | null
	allowedRoutes: readonly string[]
}) {
	const router = useRouter()
	const pathname = usePathname()
	const [view, setView] = useState<"congratulations" | "terms" | "tour" | null>(null)
	const steps = useMemo(() => tourSteps(allowedRoutes), [allowedRoutes])

	useEffect(() => {
		const progress = readWelcomeProgress(userId)
		if (progress.stage && (!progress.companyId || progress.companyId === companyId))
			setView(progress.stage)
		// Automated browsers drive the pages themselves, so nothing opens over them.
		else if (!navigator.webdriver && shouldStartTour({ progress, pathname, accountCreatedAt }))
			setView("tour")
		// Once per visit: moving between pages must not open it again.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [userId, companyId])

	function agree() {
		saveWelcomeProgress(userId, {
			stage: undefined,
			terms: { version: TERMS_VERSION, companyId, agreedAt: new Date().toISOString() },
		})
		router.push("/dashboard")
		setView(readWelcomeProgress(userId).tourSeen ? null : "tour")
	}

	return (
		<>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				aria-label="Take a tour"
				aria-haspopup="dialog"
				title="Take a tour"
				data-tour-launcher=""
				className="gap-2"
				onClick={() => setView("tour")}
			>
				<HugeiconsIcon icon={HelpCircleIcon} className="size-4" aria-hidden="true" />
				<span className="hidden lg:inline">Take a tour</span>
			</Button>
			{view === "congratulations" || view === "terms" ? (
				<WorkspaceWelcome
					stage={view}
					onContinue={() => {
						saveWelcomeProgress(userId, { stage: "terms" })
						setView("terms")
					}}
					onAgree={agree}
				/>
			) : null}
			{view === "tour" ? (
				<WorkspaceTour
					steps={steps}
					onClose={() => {
						saveWelcomeProgress(userId, { tourSeen: true })
						setView(null)
					}}
				/>
			) : null}
		</>
	)
}
