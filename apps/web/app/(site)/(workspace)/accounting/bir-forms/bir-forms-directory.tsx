"use client"

import type { Route } from "next"
import Link from "next/link"

import type { AppRole } from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import { birFormPath, getCompanyBirFormGroups } from "@/features/accounting-fmis/bir-form-catalog"

import { useSetupProgress } from "../components/setup-onboarding-context"

export default function BirFormsDirectory({
	role,
	allowedRoutes,
}: {
	role: AppRole
	allowedRoutes: readonly string[]
}) {
	const { state } = useSetupProgress()
	const groups = getCompanyBirFormGroups(state.registeredBirForms ?? [])
		.map(group => ({
			...group,
			forms: group.forms.filter(form =>
				canAccessRouteForUser(role, birFormPath(form.slug), allowedRoutes)
			),
		}))
		.filter(group => group.forms.length > 0)
	return (
		<PsmsModulePage
			title="BIR Forms"
			description="Choose a form to view your returns or prepare a draft."
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "QAccounting", href: "/accounting" },
				{ label: "BIR Forms" },
			]}
		>
			{groups.length === 0 ? (
				<p className="text-muted-foreground rounded-lg border p-4 text-sm">
					No registered BIR forms are available for your account. Ask your company administrator to
					configure Registered Tax Types in Company Profile.
				</p>
			) : null}
			<RecordTableViewport label="BIR forms directory" className="rounded-lg border">
				<table className="w-full text-sm" aria-label="Available BIR forms">
					<thead>
						<tr className="border-b text-left text-xs">
							<th scope="col" className="w-20 px-3 py-2 font-medium whitespace-nowrap">
								Form No.
							</th>
							<th scope="col" className="px-3 py-2 font-medium">
								Form and Purpose
							</th>
							<th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">
								Category
							</th>
							<th
								scope="col"
								className="hidden w-28 px-3 py-2 font-medium whitespace-nowrap sm:table-cell"
							>
								Frequency
							</th>
							<th scope="col" className="w-24 px-3 py-2 text-right font-medium whitespace-nowrap">
								Actions
							</th>
						</tr>
					</thead>
					<tbody>
						{groups.flatMap(group =>
							group.forms.map(form => (
								<tr key={form.slug} className="hover:bg-muted/30 border-b last:border-0">
									<td className="px-3 py-3 align-top font-medium whitespace-nowrap">
										{form.formNo}
									</td>
									<td className="px-3 py-3 align-top">
										<div className="font-medium">{form.shortTitle}</div>
										<div className="text-muted-foreground mt-0.5 hidden max-w-2xl text-xs leading-relaxed md:block">
											{form.description}
										</div>
										<div className="text-muted-foreground mt-1 text-xs sm:hidden">
											{form.frequency}
										</div>
									</td>
									<td className="text-muted-foreground hidden px-3 py-3 align-top text-xs md:table-cell">
										{group.shortTitle}
									</td>
									<td className="text-muted-foreground hidden px-3 py-3 align-top text-xs sm:table-cell">
										{form.frequency}
									</td>
									<td className="px-3 py-3 text-right align-top">
										<RowActionsMenu label={`Actions for ${form.formNo}`}>
											<Button
												size="sm"
												variant="ghost"
												render={<Link href={birFormPath(form.slug) as Route} />}
											>
												Open Form
											</Button>
										</RowActionsMenu>
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</RecordTableViewport>
		</PsmsModulePage>
	)
}
