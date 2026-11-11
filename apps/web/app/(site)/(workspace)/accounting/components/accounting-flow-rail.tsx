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

const sourceDocumentSteps: FlowStep[] = [
	{
		label: "Sales Invoice",
		href: "/accounting/sales-invoice",
		note: "Create a draft, then post the official sales invoice",
	},
	{
		label: "Purchase Invoice",
		href: "/accounting/accounts-payable?tab=invoices",
		note: "Record the supplier invoice and cash disbursement together",
	},
	{
		label: "Purchase Orders",
		href: "/accounting/purchase-orders",
		note: "Record an unpaid purchase and settle it later through Payments",
	},
]

const transactionSteps: FlowStep[] = [
	{
		label: "Payments",
		href: "/accounting/payments",
		note: "Review disbursements and manually pay full or partial purchase order balances",
	},
	{
		label: "Receipts",
		href: "/accounting/receipts",
		note: "Collect full or partial customer payments",
	},
]

const officialBookSteps: FlowStep[] = [
	{
		label: "Sales Book Journal",
		href: "/accounting/sales-book-journal",
		note: "Posted Sales Invoices",
	},
	{
		label: "Cash Receipts Journal",
		href: "/accounting/cash-receipts-journal",
		note: "Posted customer payments and refunds",
	},
	{
		label: "Purchases Book Journal",
		href: "/accounting/purchases-book-journal",
		note: "Posted Purchase Invoices",
	},
	{
		label: "Cash Disbursements Journal",
		href: "/accounting/cash-disbursements-journal",
		note: "Paid and reversed Disbursement Vouchers",
	},
]

const complianceSteps: FlowStep[] = [
	{
		label: "Discounts",
		href: "/accounting/discounts",
		note: "SC/PWD and other approved sales discounts",
	},
	{
		label: "Void Transactions",
		href: "/accounting/void-transactions",
		note: "Approve and reverse a posted sales invoice",
	},
	{
		label: "Sales Return",
		href: "/accounting/sales-return",
		note: "Record returned goods or services",
	},
	{
		label: "Refund Transactions",
		href: "/accounting/refund-transactions",
		note: "Document the refund tender and VAT effect",
	},
	{
		label: "X Reading",
		href: "/accounting/x-reading",
		note: "Shift reading without resetting totals",
	},
	{
		label: "Z Reading",
		href: "/accounting/z-reading",
		note: "Finalize and reset end-of-day totals",
	},
]

const setupSection: FlowSection = {
	title: "Setup",
	description: "Complete the accounting configuration before posting transactions.",
	steps: setupSteps,
}

const sourceDocumentsSection: FlowSection = {
	title: "Source Documents",
	description: "Record customer sales, paid supplier purchases, or unpaid purchase orders.",
	steps: sourceDocumentSteps,
}

const transactionSection: FlowSection = {
	title: "Transaction Posting",
	description: "Post collections and supplier payments against their source documents.",
	steps: transactionSteps,
}

const officialBooksSection: FlowSection = {
	title: "Official Books",
	description: "Successful postings create traceable records in the applicable official book.",
	steps: officialBookSteps,
}

const complianceSection: FlowSection = {
	title: "BIR Compliance & Sales Controls",
	description: "Handle discounts, corrections, refunds, and required terminal readings.",
	steps: complianceSteps,
}

const reportingSection: FlowSection = {
	title: "Ledger, Reports & Filing",
	description: "Review the canonical ledger and produce financial and BIR outputs.",
	steps: [
		{ label: "General Journal", href: "/accounting/general-journal" },
		{ label: "General Ledger", href: "/accounting/general-ledger" },
		{ label: "Trial Balance", href: "/accounting/trial-balance" },
		{ label: "Financial Statements / Reports", href: "/accounting/financial-statements" },
		{ label: "BIR Forms", href: "/accounting/bir-forms" },
		{ label: "Audit Trail", href: "/accounting/audit-trail" },
	],
}

const flowSections = [
	setupSection,
	sourceDocumentsSection,
	transactionSection,
	officialBooksSection,
	complianceSection,
	reportingSection,
]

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
				<div className="from-border absolute bottom-0 left-[13px] top-10 w-px bg-gradient-to-b to-transparent" />
			)}
			<div
				className={cn(
					"absolute left-0 top-2.5 grid size-6 place-items-center rounded-full border text-[11px] font-semibold shadow-sm",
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
					"hover:border-primary/40 hover:bg-primary/[0.04] group mb-2 block rounded-lg border p-3 text-sm shadow-[0_12px_28px_-24px_rgba(15,23,42,0.7)] transition",
					active
						? "border-primary/45 bg-primary/[0.08] text-primary ring-primary/15 ring-1"
						: "border-border/75 text-foreground bg-background"
				)}
			>
				<div className="flex items-center justify-between gap-2">
					<span className="font-medium leading-tight">{step.label}</span>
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
			{flowSections.map((section, index) => (
				<div key={section.title} className="space-y-4">
					<SectionCard section={section}>
						<LinearSection {...section} onNavigate={onNavigate} />
					</SectionCard>
					{index === flowSections.length - 1 ? null : (
						<div className="flex justify-center">
							<HugeiconsIcon icon={ArrowDown01Icon} className="text-muted-foreground size-4" />
						</div>
					)}
				</div>
			))}
		</div>
	)
}

export function AccountingFlowRail({ floating = false }: { floating?: boolean }) {
	const [open, setOpen] = useState(false)

	return (
		<Sheet open={open} onOpenChange={setOpen}>
			<SheetTrigger
				render={
					<Button
						type="button"
						aria-label="Accounting workflow"
						variant={floating ? "default" : "ghost"}
						size="sm"
						className={floating ? "fixed bottom-5 right-5 z-40 gap-2 shadow-sm" : "gap-2"}
					/>
				}
			>
				<HugeiconsIcon icon={WorkflowCircle06Icon} className="size-4" />
				<span className={floating ? "" : "hidden lg:inline"}>Workflow</span>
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
						Follow source documents through posting, official books, compliance controls, ledger
						reporting, BIR filing, and audit.
					</SheetDescription>
				</SheetHeader>
				<div className="bg-muted/60 min-h-0 flex-1 overflow-y-auto px-4 py-4">
					<AccountingFlowContent onNavigate={() => setOpen(false)} />
				</div>
			</SheetContent>
		</Sheet>
	)
}
