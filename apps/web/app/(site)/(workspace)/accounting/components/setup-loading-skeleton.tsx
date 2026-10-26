"use client"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import type { PageBreadcrumb } from "@/core/components/page-header"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Skeleton } from "@/core/components/ui/skeleton"

import { useSetupOnboardingMode } from "./setup-onboarding-context"

type SetupLoadingVariant = "profile" | "accounts" | "tax" | "template" | "opening" | "table"

const pages = {
	profile: {
		title: "Company Profile",
		description:
			"Set up your company’s identity, registration, and contact details. We’ll use these across your invoices and reports.",
	},
	accounts: {
		title: "Chart of Accounts",
		description:
			"Maintain posting accounts used by POS sales, VAT, receivables, payables, inventory, discounts, refunds, and books.",
	},
	tax: {
		title: "Tax Configuration",
		description:
			"Configure VAT, non-VAT, exempt, zero-rated, and out-of-scope tax rules used by products, sales, BIR returns, and verified 0605 payment mappings.",
	},
	template: {
		title: "Invoice Template",
		description: "Customize your company’s invoice template.",
	},
	opening: {
		title: "Opening Trial Balance",
		description: "Enter and balance the opening balances for your company accounts.",
	},
	table: { title: "Workspace Setup", description: "Manage the records for your company." },
} as const

function Fields({ count, readOnly = false }: { count: number; readOnly?: boolean }) {
	return (
		<div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
			{Array.from({ length: count }, (_, index) => (
				<div key={index} className="min-w-0 space-y-2">
					<Skeleton className="h-3 w-28 max-w-full" />
					<Skeleton className={readOnly ? "h-4 w-3/4" : "h-11 w-full rounded-xl"} />
				</div>
			))}
		</div>
	)
}

function Profile({ onboarding }: { onboarding: boolean }) {
	const sections = [3, 5, 4, 6]
	return (
		<div
			data-loading-layout={onboarding ? "company-form" : "company-summary"}
			className={
				onboarding
					? "grid items-start gap-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8"
					: "space-y-5"
			}
		>
			{onboarding ? (
				<aside className="space-y-3">
					<div className="rounded-2xl bg-[#152b4d] p-5">
						<Skeleton className="h-3 w-28 bg-white/15" />
						<Skeleton className="mt-4 h-6 w-40 bg-white/15" />
						<Skeleton className="mt-3 h-3 w-full bg-white/15" />
						<Skeleton className="mt-2 h-3 w-4/5 bg-white/15" />
						<Skeleton className="mt-7 h-2 w-full bg-white/15" />
					</div>
					<div className="grid grid-cols-2 gap-1 lg:grid-cols-1">
						{sections.map((_, index) => (
							<div key={index} className="flex items-center gap-3 p-3">
								<Skeleton className="size-7 shrink-0 rounded-lg" />
								<Skeleton className="h-3 w-28 max-w-full" />
							</div>
						))}
					</div>
				</aside>
			) : (
				<section className="bg-card overflow-hidden rounded-2xl border">
					<div className="bg-muted h-1.5" />
					<div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
						<div className="flex min-w-0 items-center gap-4">
							<Skeleton className="size-20 shrink-0 rounded-2xl" />
							<div className="min-w-0 space-y-3">
								<Skeleton className="h-3 w-24" />
								<Skeleton className="h-7 w-60 max-w-full" />
								<Skeleton className="h-4 w-36" />
							</div>
						</div>
						<div className="flex gap-2">
							<Skeleton className="h-10 w-28 rounded-xl" />
							<Skeleton className="h-10 w-28 rounded-xl" />
						</div>
					</div>
					<div className="bg-muted/30 border-t p-5 sm:px-7">
						<div className="grid gap-5 sm:grid-cols-3">
							{Array.from({ length: 3 }, (_, index) => (
								<div key={index} className="space-y-2">
									<Skeleton className="h-3 w-20" />
									<Skeleton className="h-4 w-32 max-w-full" />
								</div>
							))}
						</div>
					</div>
				</section>
			)}
			<div className={onboarding ? "min-w-0 space-y-5" : "grid items-start gap-5 xl:grid-cols-2"}>
				{sections.map((count, index) => (
					<section key={index} className="bg-card overflow-hidden rounded-2xl border">
						<div className="flex items-center gap-3 border-b px-5 py-5 sm:px-6">
							<Skeleton className="size-8 shrink-0 rounded-lg" />
							<div className="min-w-0 flex-1 space-y-2">
								<Skeleton className="h-4 w-36 max-w-full" />
								{onboarding ? <Skeleton className="h-3 w-3/4" /> : null}
							</div>
						</div>
						<div className="p-5 sm:p-6">
							<Fields count={count} readOnly={!onboarding} />
							{onboarding && index === 0 ? (
								<div className="bg-muted/20 mt-5 flex items-center gap-4 rounded-xl border border-dashed p-4">
									<Skeleton className="size-16 shrink-0 rounded-xl" />
									<div className="space-y-2">
										<Skeleton className="h-4 w-36 max-w-full" />
										<Skeleton className="h-3 w-28" />
									</div>
								</div>
							) : null}
						</div>
					</section>
				))}
			</div>
		</div>
	)
}

function Preset() {
	return (
		<div
			data-loading-layout="preset-prompt"
			className="bg-card flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
		>
			<div className="flex min-w-0 items-start gap-3.5">
				<Skeleton className="size-11 shrink-0 rounded-xl" />
				<div className="min-w-0 space-y-2">
					<Skeleton className="h-2.5 w-24" />
					<Skeleton className="h-4 w-48 max-w-full" />
					<Skeleton className="h-3 w-64 max-w-full" />
				</div>
			</div>
			<Skeleton className="h-10 w-full rounded-lg sm:w-36" />
		</div>
	)
}

function Records({
	tax,
	onboarding,
	preset,
}: {
	tax: boolean
	onboarding: boolean
	preset: boolean
}) {
	return (
		<div data-loading-layout={tax ? "tax-records" : "account-records"} className="space-y-4">
			{preset ? <Preset /> : null}
			<div className="bg-card rounded-lg border p-4">
				{onboarding ? (
					<div className="mb-5 flex flex-wrap items-center justify-between gap-3">
						<div className="space-y-2">
							<Skeleton className="h-5 w-48 max-w-full" />
							<Skeleton className="h-3 w-64 max-w-full" />
						</div>
						<Skeleton className="h-9 w-28" />
					</div>
				) : (
					<div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row">
						<Skeleton className="h-9 w-60 max-w-full rounded-lg" />
						<Skeleton className="h-9 w-72 max-w-full rounded-lg" />
					</div>
				)}
				<DataTableSkeleton
					columnCount={tax ? 9 : 8}
					rowCount={6}
					announce={false}
					showPagination={!onboarding}
				/>
			</div>
		</div>
	)
}

function Template() {
	return (
		<div data-loading-layout="template-editor" className="space-y-4">
			<Skeleton className="h-16 w-full rounded-lg" />
			<div className="grid gap-5 xl:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
				<section className="bg-card min-w-0 overflow-hidden rounded-lg border">
					<div className="bg-muted/35 space-y-2 border-b p-4">
						<Skeleton className="h-5 w-36" />
						<Skeleton className="h-3 w-64 max-w-full" />
					</div>
					<div className="space-y-6 p-4">
						<Fields count={4} />
						<div className="flex items-center gap-4 rounded-xl border p-4">
							<Skeleton className="size-16 shrink-0 rounded-xl" />
							<div className="space-y-2">
								<Skeleton className="h-4 w-28" />
								<Skeleton className="h-3 w-40 max-w-full" />
							</div>
						</div>
						<Fields count={4} />
						<Skeleton className="h-24 w-full" />
					</div>
					<div className="flex flex-wrap justify-between gap-3 border-t p-4">
						<Skeleton className="h-3 w-28" />
						<Skeleton className="h-9 w-32" />
					</div>
				</section>
				<section className="bg-muted/35 min-w-0 rounded-lg border p-4">
					<Skeleton className="h-4 w-28" />
					<Skeleton className="mt-2 h-3 w-3/4" />
					<Skeleton className="mt-5 h-3 w-20" />
					<Skeleton className="mt-2 h-10 w-full" />
					<div
						data-loading-layout="invoice-document"
						className="bg-card mx-auto mt-4 aspect-[620/880] w-full max-w-[620px] space-y-7 border px-[7%] py-[6%] shadow-sm"
					>
						<div className="flex justify-between gap-4">
							<div className="w-3/5 space-y-2">
								<Skeleton className="h-5 w-full" />
								<Skeleton className="h-2.5 w-3/4" />
								<Skeleton className="h-2.5 w-full" />
							</div>
							<Skeleton className="size-12 shrink-0" />
						</div>
						<Skeleton className="mx-auto h-6 w-28" />
						<div className="space-y-3">
							<Skeleton className="h-3 w-full" />
							<Skeleton className="h-3 w-4/5" />
							<Skeleton className="h-3 w-full" />
						</div>
						<div className="space-y-5 border-y py-4">
							{Array.from({ length: 4 }, (_, index) => (
								<div key={index} className="grid grid-cols-[2fr_1fr_1fr] gap-4">
									<Skeleton className="h-3" />
									<Skeleton className="h-3" />
									<Skeleton className="h-3" />
								</div>
							))}
						</div>
						<div className="ml-auto w-1/2 space-y-3">
							<Skeleton className="h-3 w-full" />
							<Skeleton className="h-4 w-full" />
						</div>
					</div>
				</section>
			</div>
		</div>
	)
}

function Opening() {
	return (
		<section
			data-loading-layout="opening-balances"
			className="bg-card overflow-hidden rounded-lg border"
		>
			<div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
				<div className="space-y-2">
					<Skeleton className="h-5 w-40" />
					<Skeleton className="h-3 w-80 max-w-full" />
				</div>
				<Skeleton className="h-9 w-40" />
			</div>
			<DataTableSkeleton columnCount={6} rowCount={6} announce={false} showPagination={false} />
			<div
				data-loading-layout="balance-totals"
				className="bg-muted/40 grid grid-cols-2 gap-4 border-t p-4 sm:grid-cols-4"
			>
				{Array.from({ length: 4 }, (_, index) => (
					<div key={index} className="space-y-2">
						<Skeleton className="h-3 w-16" />
						<Skeleton className="h-5 w-24 max-w-full" />
					</div>
				))}
			</div>
		</section>
	)
}

function Footer() {
	return (
		<div className="bg-card mt-5 flex flex-col-reverse gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
			<Skeleton className="h-9 w-28" />
			<Skeleton className="h-9 w-28" />
			<Skeleton className="h-10 w-40" />
		</div>
	)
}

export function SetupLoadingSkeleton({
	variant = "table",
	mode = "auto",
	title,
	description,
	breadcrumbs,
}: {
	variant?: SetupLoadingVariant
	mode?: "auto" | "onboarding" | "workspace"
	title?: string
	description?: string
	breadcrumbs?: PageBreadcrumb[]
}) {
	const inOnboarding = useSetupOnboardingMode()
	const onboarding = mode === "auto" ? inOnboarding : mode === "onboarding"
	const page = pages[variant]
	const pageTitle = title ?? page.title
	const content =
		variant === "profile" ? (
			<Profile onboarding={onboarding} />
		) : variant === "template" ? (
			<Template />
		) : variant === "opening" ? (
			<Opening />
		) : (
			<Records
				tax={variant === "tax"}
				onboarding={onboarding}
				preset={variant === "accounts" || variant === "tax"}
			/>
		)
	const status = (
		<div role="status" aria-label={`Loading ${pageTitle}`} aria-busy="true" className="min-w-0">
			<span className="sr-only">Loading {pageTitle}…</span>
			<div aria-hidden="true">
				{content}
				{onboarding ? <Footer /> : null}
			</div>
		</div>
	)
	if (!onboarding)
		return (
			<PsmsModulePage
				title={pageTitle}
				description={description ?? page.description}
				breadcrumbs={breadcrumbs}
			>
				{status}
			</PsmsModulePage>
		)
	return (
		<main className="text-foreground dark:bg-background min-h-screen bg-slate-50 px-4 py-5 md:px-8 md:py-8">
			<div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
				<header
					aria-hidden="true"
					className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
				>
					<QAccountingBrand />
					<div className="flex gap-2">
						<Skeleton className="h-6 w-20 rounded-full" />
						<Skeleton className="h-8 w-24" />
					</div>
				</header>
				<div aria-hidden="true" className="bg-background overflow-hidden rounded-2xl border p-2">
					<div className="grid min-w-220 grid-cols-5 gap-2">
						{Array.from({ length: 5 }, (_, index) => (
							<div key={index} className="space-y-2 rounded-xl border px-3 py-3">
								<Skeleton className="h-6 w-28" />
								<Skeleton className="h-3 w-32" />
								<Skeleton className="h-3 w-20" />
							</div>
						))}
					</div>
				</div>
				<section
					className={
						variant === "profile"
							? "mx-auto w-full max-w-6xl pb-2"
							: `bg-background mx-auto w-full ${variant === "template" ? "max-w-7xl" : variant === "opening" ? "max-w-6xl" : "max-w-5xl"} overflow-hidden rounded-3xl border shadow-2xl shadow-slate-900/10`
					}
				>
					<div
						className={variant === "profile" ? "pt-4 pb-7 sm:pt-6" : "border-b px-5 py-5 md:px-7"}
					>
						<div aria-hidden="true" className="space-y-3">
							<Skeleton className="h-4 w-28" />
							<h1
								className={
									variant === "profile"
										? "text-3xl font-semibold tracking-tight md:text-4xl"
										: "text-2xl font-semibold tracking-tight md:text-3xl"
								}
							>
								{pageTitle}
							</h1>
							<p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
								{description ?? page.description}
							</p>
						</div>
					</div>
					<div className={variant === "profile" ? undefined : "p-5 md:p-7"}>{status}</div>
				</section>
			</div>
		</main>
	)
}
