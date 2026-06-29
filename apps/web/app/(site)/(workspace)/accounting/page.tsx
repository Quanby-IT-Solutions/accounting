"use client"

import { useEffect, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
	ArrowRight01Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	getAccountingCategoryBySlug,
	getAccountingCategorySlug,
	getAccountingModulesByCategory,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"

export default function AccountingPage() {
	const searchParams = useSearchParams()
	const selectedCategory = getAccountingCategoryBySlug(searchParams.get("category"))
	const { data: session, isPending } = authClient.useSession()
	const [hasMounted, setHasMounted] = useState(false)
	const currentRole = extractAppRoleOrDefault(session?.user)
	const groupedModules = getAccountingModulesByCategory()
		.filter(([category]) => !selectedCategory || category === selectedCategory)
		.map(
			([category, modules]) =>
				[
					category,
					modules.filter(module => canAccessAnyCapability(currentRole, [module.accessCapability])),
				] as const
		)
		.filter(([, modules]) => modules.length > 0)
	const visibleModules = groupedModules.flatMap(([, modules]) => modules)
	const pageTitle = selectedCategory ? `${selectedCategory} Workspace` : "Quanby POS + Accounting"
	const pageDescription = selectedCategory
		? `Browse the ${selectedCategory.toLowerCase()} pages, sample records, and direct module links for Quanby.`
		: "BIR-compliant POS, books of accounts, financial reports, BIR reporting, and compliance controls."
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: selectedCategory ? "/accounting" : undefined },
		...(selectedCategory ? [{ label: selectedCategory }] : []),
	]
	const seededRecordTotal = visibleModules.reduce(
		(total, module) => total + module.defaultRows.length,
		0
	)
	const complianceOutputCount = visibleModules
		.filter(module => module.category === "Reports" || module.category === "Audit and Compliance")
		.reduce((total, module) => total + module.defaultRows.length, 0)
	const birOutputCount =
		visibleModules.find(module => module.slug === "bir-reports")?.defaultRows.length ?? 0

	useEffect(() => {
		setHasMounted(true)
	}, [])

	if (isPending || !hasMounted) {
		return (
			<PsmsModulePage title={pageTitle} description={pageDescription} breadcrumbs={breadcrumbs}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (
		!canAccessAnyCapability(currentRole, [
			"setup.company_profile",
			"sales.invoice_receipt",
			"accounting.general_ledger",
			"reports.bir",
		])
	) {
		return (
			<PsmsModulePage title={pageTitle} description={pageDescription} breadcrumbs={breadcrumbs}>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Your role does not have access to Quanby POS + Accounting modules.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={pageTitle}
			description={pageDescription}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">
						{visibleModules.length} {selectedCategory ? selectedCategory : "Quanby"} Pages
					</Badge>
					{selectedCategory ? (
						<Button
							variant="outline"
							nativeButton={false}
							render={<Link href={"/accounting" as Route} />}
						>
							View All
						</Button>
					) : null}
					<Button
						variant="outline"
						nativeButton={false}
						render={<Link href={"/accounting/bir-reports" as Route} />}
					>
						Open BIR Reports
					</Button>
				</div>
			}
		>
			<div className="flex flex-col gap-5">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Available Pages"
						value={visibleModules.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Seed Records"
						value={seededRecordTotal}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Compliance Outputs"
						value={complianceOutputCount}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="BIR Report Types"
						value={birOutputCount}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
				</div>

				{groupedModules.map(([category, modules]) => (
<<<<<<< HEAD
					<div
						key={category}
						className="border-border/80 rounded-xl border bg-white p-4 shadow-[0_18px_36px_-30px_rgba(15,23,42,0.75)]"
					>
=======
					<div key={category} className="bg-background rounded-lg border p-4">
>>>>>>> 8d089ee2efd5bf3b20cbad7c909268e3dc36135f
						<div className="flex items-center justify-between">
							<h2 className="text-xl font-semibold tracking-tight">{category}</h2>
							<div className="flex flex-wrap items-center justify-end gap-2">
								<Badge variant="outline">{modules.length} pages</Badge>
								{!selectedCategory ? (
									<Button
										variant="outline"
										nativeButton={false}
										render={
											<Link
												href={
													`/accounting?category=${getAccountingCategorySlug(category)}` as Route
												}
											/>
										}
									>
										Open Category
									</Button>
								) : null}
							</div>
						</div>
						<div className="mt-4 grid gap-4 xl:grid-cols-2">
							{modules.map(module => (
								<Card
									key={module.slug}
									className="border-border/70 bg-gradient-to-br from-white via-white to-slate-50/80 transition hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-[0_18px_36px_-28px_rgba(14,116,144,0.5)]"
								>
									<CardHeader className="gap-3">
										<div className="flex items-start gap-3">
											<div className="border-primary/15 bg-primary/[0.07] text-primary grid size-11 shrink-0 place-items-center rounded-xl border">
												<span className="text-sm font-bold">{module.prefix}</span>
											</div>
											<div className="min-w-0">
												<CardTitle className="truncate text-lg">{module.title}</CardTitle>
												<div className="mt-1 flex flex-wrap items-center gap-1.5">
													<Badge
														variant={
															module.coverage === "linked"
																? "secondary"
																: module.coverage === "hybrid"
																	? "default"
																	: "outline"
														}
													>
														{module.coverage === "linked"
															? "Linked"
															: module.coverage === "hybrid"
																? "Hybrid"
																: "New"}
													</Badge>
													<Badge variant="outline">{module.defaultRows.length} records</Badge>
												</div>
											</div>
										</div>
										<CardAction>
											<Button
												variant="ghost"
												size="icon-sm"
												nativeButton={false}
												render={<Link href={`/accounting/${module.slug}` as Route} />}
											>
												<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" />
												<span className="sr-only">Open {module.title}</span>
											</Button>
										</CardAction>
										<CardDescription className="min-h-12 leading-relaxed">
											{module.description}
										</CardDescription>
									</CardHeader>
									<CardContent className="space-y-4">
										<div className="flex flex-wrap gap-2">
											{module.capabilities.map(capability => (
												<Badge
													key={capability}
													variant="outline"
													className="bg-background/80 text-xs font-medium"
												>
													{capability}
												</Badge>
											))}
										</div>
										<div className="grid grid-cols-2 gap-2 rounded-lg border bg-white/70 p-2 text-xs">
											<div>
												<div className="text-muted-foreground">Route</div>
												<div className="mt-1 truncate font-medium">/accounting/{module.slug}</div>
											</div>
											<div>
												<div className="text-muted-foreground">Connected</div>
												<div className="mt-1 truncate font-medium">
													{module.linkedPages.length || "None"}
												</div>
											</div>
										</div>
									</CardContent>
									<CardFooter className="gap-2 bg-white/75">
										<Button
											nativeButton={false}
											render={<Link href={`/accounting/${module.slug}` as Route} />}
										>
											Open Module
											<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" />
										</Button>
										{module.linkedPages[0] && (
											<Button
												variant="outline"
												nativeButton={false}
												render={<Link href={module.linkedPages[0].href as Route} />}
											>
												Open Connected Page
											</Button>
										)}
									</CardFooter>
								</Card>
							))}
						</div>
					</div>
				))}
			</div>
		</PsmsModulePage>
	)
}
