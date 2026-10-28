"use client"

import { useEffect, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import {
	getAccountingCategoryBySlug,
	getAccountingCategorySlug,
	getAccountingModulesByCategory,
} from "@/features/accounting-fmis/accounting-modules"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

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
	const pageTitle = selectedCategory
		? `${selectedCategory} Workspace`
		: "Quanby Computerized Accounting System"
	const pageDescription = selectedCategory
		? `Choose a ${selectedCategory.toLowerCase()} page to continue.`
		: "Manage invoices, payments, books, reports, and compliance."
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{
			label: "Quanby Computerized Accounting System",
			href: selectedCategory ? "/accounting" : undefined,
		},
		...(selectedCategory ? [{ label: selectedCategory }] : []),
	]

	useEffect(() => setHasMounted(true), [])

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
				<p className="text-muted-foreground py-8 text-sm">
					Your role does not have access to Quanby Computerized Accounting System modules.
				</p>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title={pageTitle}
			description={pageDescription}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap gap-2">
					{selectedCategory ? (
						<Button variant="outline" nativeButton={false} render={<Link href="/accounting" />}>
							View All
						</Button>
					) : null}
					<Button
						variant="outline"
						nativeButton={false}
						render={<Link href="/accounting/bir-reports" />}
					>
						Open BIR Reports
					</Button>
				</div>
			}
		>
			<div className="space-y-10">
				{groupedModules.map(([category, modules]) => (
					<section key={category} aria-label={category}>
						<div className="mb-2 flex items-center justify-between gap-4">
							<h2 className="text-base font-semibold">{category}</h2>
							{!selectedCategory ? (
								<Link
									className="text-muted-foreground hover:text-foreground text-sm"
									href={`/accounting?category=${getAccountingCategorySlug(category)}` as Route}
								>
									View category
								</Link>
							) : null}
						</div>
						<div className="grid gap-x-10 xl:grid-cols-2">
							{modules.map(module => (
								<div key={module.slug} className="border-b py-4">
									<Link
										href={`/accounting/${module.slug}` as Route}
										className="group focus-visible:ring-ring flex items-start justify-between gap-4 outline-none focus-visible:ring-2"
									>
										<div className="min-w-0">
											<h3 className="group-hover:text-primary text-sm font-semibold">
												{module.title}
											</h3>
											<p className="text-muted-foreground mt-1 text-sm leading-relaxed">
												{module.description}
											</p>
										</div>
										<HugeiconsIcon
											icon={ArrowRight01Icon}
											className="text-muted-foreground mt-1 size-4 shrink-0"
										/>
									</Link>
									{module.linkedPages[0] ? (
										<Link
											className="text-primary mt-2 inline-block text-xs hover:underline"
											href={module.linkedPages[0].href as Route}
										>
											{module.linkedPages[0].label}
										</Link>
									) : null}
								</div>
							))}
						</div>
					</section>
				))}
			</div>
		</PsmsModulePage>
	)
}
