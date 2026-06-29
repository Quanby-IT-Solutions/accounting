"use client"

import { useState, type ReactNode } from "react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import {
	ArrowDown01Icon,
	ArrowRight01Icon,
	CheckmarkCircle02Icon,
	WorkflowCircle06Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@/core/components/ui/sheet"
import { cn } from "@/core/lib/utils"

type FlowStep = {
	label: string
	href: string
	note?: string
}

type FlowSection = {
	title: string
	description: string
	steps: FlowStep[]
}

const setupSteps: FlowStep[] = [
	{ label: "Company Profile", href: "/accounting/company-profile" },
	{ label: "Chart of Accounts", href: "/accounting/chart-of-accounts" },
	{ label: "Tax Configuration", href: "/accounting/tax-configuration" },
	{ label: "Invoice Template", href: "/accounting/receipt-template" },
	{ label: "Opening Trial Balance", href: "/accounting/opening-trial-balance" },
]

const salesSteps: FlowStep[] = [
	{ label: "Sales", href: "/accounting?category=sales", note: "Start sales cycle" },
	{ label: "Create Invoice", href: "/accounting/sales-invoice" },
	{
		label: "Record Sale / Receivable",
		href: "/accounting/payments",
		note: "Payments and receivable collection",
	},
	{ label: "Submitted", href: "/accounting/sales-invoice", note: "Invoice ready for action" },
]

const branchSections: FlowSection[] = [
	{
		title: "Submitted Actions",
		description: "Actions available after an invoice is submitted.",
		steps: [
			{
				label: "X Reading",
				href: "/accounting/x-reading",
				note: "Reads sales activity for the period",
			},
			{ label: "Void Transactions", href: "/accounting/void-transactions" },
		],
	},
	{
		title: "Payment & Closeout",
		description: "Payment, paid-invoice references, refunds, and period close.",
		steps: [
			{
				label: "Record Payment",
				href: "/accounting/payments",
				note: "Reduces outstanding balance",
			},
			{ label: "Refund Transactions", href: "/accounting/refund-transactions" },
			{ label: "References Paid Invoice", href: "/accounting/payments" },
			{ label: "Z Reading", href: "/accounting/z-reading", note: "Closes sales period" },
		],
	},
]

const setupSection: FlowSection = {
	title: "Setup",
	description: "Complete the accounting configuration before posting transactions.",
	steps: setupSteps,
}

const salesSection: FlowSection = {
	title: "Sales Cycle",
	description: "Create invoices, record sales, and move receivables through payment.",
	steps: salesSteps,
}

const booksSection: FlowSection = {
	title: "Books & Reports",
	description: "Post entries, review ledgers, and produce reporting outputs.",
	steps: [
		{ label: "General Journal", href: "/accounting/general-journal" },
		{ label: "General Ledger", href: "/accounting/general-ledger" },
		{ label: "Trial Balance", href: "/accounting/trial-balance" },
		{ label: "Financial Statements / Reports", href: "/accounting/financial-statements" },
	],
}

function isStepActive(step: FlowStep, pathname: string, searchParams: URLSearchParams) {
	const [path, query] = step.href.split("?")
	if (path !== pathname) return false
	if (!query) return true
	const params = new URLSearchParams(query)
	return Array.from(params.entries()).every(([key, value]) => searchParams.get(key) === value)
}

function FlowLink({
	step,
	isLast,
	index,
	onNavigate,
}: {
	step: FlowStep
	isLast?: boolean
	index: number
	onNavigate?: () => void
}) {
	const pathname = usePathname()
	const searchParams = useSearchParams()
	const active = isStepActive(step, pathname, searchParams)

	return (
		<div className="relative pl-7">
			{isLast ? null : (
				<div className="from-border absolute top-10 bottom-0 left-[13px] w-px bg-gradient-to-b to-transparent" />
			)}
			<div
				className={cn(
					"absolute top-2.5 left-0 grid size-6 place-items-center rounded-full border text-[11px] font-semibold shadow-sm",
					active
						? "border-primary bg-primary text-primary-foreground"
						: "border-border bg-background text-muted-foreground"
				)}
			>
				{active ? <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3.5" /> : index + 1}
			</div>
			<Link
				href={step.href as Route}
				onClick={onNavigate}
				className={cn(
					"group hover:border-primary/40 hover:bg-primary/[0.04] mb-2 block rounded-lg border p-3 text-sm shadow-[0_12px_28px_-24px_rgba(15,23,42,0.7)] transition",
					active
						? "border-primary/45 bg-primary/[0.08] text-primary ring-primary/15 ring-1"
						: "border-border/75 text-foreground bg-white"
				)}
			>
				<div className="flex items-center justify-between gap-2">
					<span className="leading-tight font-medium">{step.label}</span>
					<HugeiconsIcon
						icon={ArrowRight01Icon}
						className="text-muted-foreground group-hover:text-primary size-3.5 shrink-0"
					/>
				</div>
				{step.note ? <div className="text-muted-foreground mt-1 text-xs">{step.note}</div> : null}
			</Link>
		</div>
	)
}

function LinearSection({ steps, onNavigate }: FlowSection & { onNavigate?: () => void }) {
	return (
		<div>
			{steps.map((step, index) => (
				<FlowLink
					key={`${step.label}-${step.href}-${index}`}
					step={step}
					isLast={index === steps.length - 1}
					index={index}
					onNavigate={onNavigate}
				/>
			))}
		</div>
	)
}

function SectionCard({ section, children }: { section: FlowSection; children: ReactNode }) {
	return (
		<section className="border-border/80 bg-card rounded-xl border p-3.5 shadow-sm">
			<div className="mb-3">
				<div className="flex items-center justify-between gap-2">
					<h3 className="text-sm font-semibold">{section.title}</h3>
					<Badge variant="outline" className="h-5 px-1.5 text-[10px]">
						{section.steps.length}
					</Badge>
				</div>
				<p className="text-muted-foreground mt-1 text-xs leading-relaxed">{section.description}</p>
			</div>
			{children}
		</section>
	)
}

function AccountingFlowContent({ onNavigate }: { onNavigate?: () => void }) {
	return (
		<div className="space-y-4">
			<SectionCard section={setupSection}>
				<LinearSection {...setupSection} onNavigate={onNavigate} />
			</SectionCard>

			<div className="flex justify-center">
				<HugeiconsIcon icon={ArrowDown01Icon} className="text-muted-foreground size-4" />
			</div>

			<SectionCard section={salesSection}>
				<LinearSection {...salesSection} onNavigate={onNavigate} />
			</SectionCard>

			<section className="border-border/80 bg-card rounded-xl border p-3.5 shadow-sm">
				<div className="mb-3">
					<div className="flex items-center justify-between gap-2">
						<h3 className="text-sm font-semibold">Branches</h3>
						<Badge variant="outline" className="h-5 px-1.5 text-[10px]">
							{branchSections.reduce((total, section) => total + section.steps.length, 0)}
						</Badge>
					</div>
					<p className="text-muted-foreground mt-1 text-xs leading-relaxed">
						Choose the next action from submitted invoices, payment collection, and closeout.
					</p>
				</div>
				<div className="space-y-3">
					{branchSections.map(section => (
						<div key={section.title} className="rounded-lg border bg-slate-50/70 p-3">
							<div className="mb-2">
								<div className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
									{section.title}
								</div>
								<div className="text-muted-foreground mt-1 text-xs">{section.description}</div>
							</div>
							<LinearSection {...section} onNavigate={onNavigate} />
						</div>
					))}
				</div>
			</section>

			<SectionCard section={booksSection}>
				<LinearSection {...booksSection} onNavigate={onNavigate} />
			</SectionCard>
		</div>
	)
}

export function AccountingFlowRail() {
	const [open, setOpen] = useState(false)

	return (
		<Sheet open={open} onOpenChange={setOpen}>
			<SheetTrigger
				render={
					<Button
						type="button"
						className="fixed right-5 bottom-5 z-40 h-11 gap-2 rounded-full px-4 shadow-lg shadow-sky-900/15"
					/>
				}
			>
				<HugeiconsIcon icon={WorkflowCircle06Icon} className="size-4" />
				<span>Flow</span>
			</SheetTrigger>
			<SheetContent side="right" className="w-[94vw] gap-0 overflow-hidden p-0 sm:max-w-lg">
				<SheetHeader className="border-border bg-muted/25 border-b p-5 pr-12">
					<SheetTitle className="flex items-center gap-2">
						<span className="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
							<HugeiconsIcon icon={WorkflowCircle06Icon} className="size-4" />
						</span>
						Accounting Flow
					</SheetTitle>
					<SheetDescription>
						Follow the correct setup, sales, books, and reports sequence.
					</SheetDescription>
				</SheetHeader>
				<div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/60 px-4 py-4">
					<AccountingFlowContent onNavigate={() => setOpen(false)} />
				</div>
			</SheetContent>
		</Sheet>
	)
}
