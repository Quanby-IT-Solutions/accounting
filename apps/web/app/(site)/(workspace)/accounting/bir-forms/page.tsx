import type { Route } from "next"
import Link from "next/link"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import {
	BIR_FORM_CATALOG,
	birFormAutomation,
	birFormAutomationLabel,
	birFormPath,
} from "@/features/accounting-fmis/bir-form-catalog"

export default function BirFormsDirectoryPage() {
	return (
		<PsmsModulePage
			title="BIR Forms"
			description="Use automated returns where the source books support them; forms without their source module remain clearly manual."
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{ label: "BIR Forms" },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">Fixed PDF templates</Badge>
					<Badge variant="outline">{BIR_FORM_CATALOG.length} forms</Badge>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Available Forms</div>
						<div className="mt-1 text-xl font-semibold">{BIR_FORM_CATALOG.length}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Payment Forms</div>
						<div className="mt-1 text-xl font-semibold">1</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Withholding Forms</div>
						<div className="mt-1 text-xl font-semibold">8</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Income Tax Returns</div>
						<div className="mt-1 text-xl font-semibold">6</div>
					</div>
				</div>

				<Card>
					<CardHeader className="border-b">
						<CardTitle>BIR Form Directory</CardTitle>
						<CardDescription>
							Each form opens its own records workspace with its own create action, PDF preview,
							drafts, and downloads.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[760px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Revision</th>
										<th className="px-4 py-3 font-semibold">Availability</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{BIR_FORM_CATALOG.map(form => (
										<tr key={form.slug} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-semibold">{form.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">{form.shortTitle}</div>
												<div className="text-muted-foreground mt-0.5 max-w-2xl text-xs">
													{form.description}
												</div>
											</td>
											<td className="px-4 py-4 align-top">{form.revision}</td>
											<td className="px-4 py-4 align-top">
												<Badge
													variant={
														birFormAutomation(form.formNo) === "manual_source_required"
															? "secondary"
															: "outline"
													}
												>
													{birFormAutomationLabel(form.formNo)}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													size="sm"
													variant="outline"
													render={<Link href={birFormPath(form.slug) as Route} />}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>
			</div>
		</PsmsModulePage>
	)
}
