"use client"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"

type UserStoryModalProps = {
	title: string
	story: string
	regulatoryBasis?: string
	acceptanceChecks?: string[]
	schemaReference?: string
	schemaColumns?: Array<string | { name: string; dataType: string; nullable?: boolean }>
	schemaTables?: Array<{
		name: string
		columns: Array<string | { name: string; dataType: string; nullable?: boolean }>
	}>
	triggerLabel?: string
}

type NormalizedSchemaColumn = {
	name: string
	dataType: string
	nullable?: boolean
}

function slugify(input: string) {
	return input
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/(^-|-$)/g, "")
}

function inferDataType(column: string) {
	const key = column.toLowerCase()
	if (key.endsWith("at") || key.includes("date") || key.includes("time")) return "timestamp"
	if (
		key.includes("qty") ||
		key.includes("quantity") ||
		key.includes("cost") ||
		key.includes("value") ||
		key.includes("amount") ||
		key.includes("balance") ||
		key.includes("depreciation") ||
		key.includes("additions") ||
		key.includes("deductions")
	) {
		return "numeric"
	}
	if (key.startsWith("is") || key.startsWith("has") || key.includes("flag")) return "boolean"
	if (key === "id") return "integer"
	if (key.endsWith("id")) return "text"
	if (key.includes("line_no") || key.includes("lineno")) return "integer"
	return "text"
}

function normalizeSchemaColumns(
	columns: Array<string | { name: string; dataType: string; nullable?: boolean }>
): NormalizedSchemaColumn[] {
	return columns.map(column =>
		typeof column === "string"
			? {
					name: column,
					dataType: inferDataType(column),
				}
			: column
	)
}

export function UserStoryModal({
	title,
	story,
	regulatoryBasis,
	acceptanceChecks = [],
	schemaReference,
	schemaColumns = [],
	schemaTables = [],
	triggerLabel = "View User Stories",
}: UserStoryModalProps) {
	const normalizedSchemaTables =
		schemaTables.length > 0
			? schemaTables.map(table => ({
					name: table.name,
					columns: normalizeSchemaColumns(table.columns),
				}))
			: schemaReference
				? [{ name: schemaReference, columns: normalizeSchemaColumns(schemaColumns) }]
				: []

	const moduleFolder = slugify(title.replace(/user stories/i, ""))
	const schemaTableNames = normalizedSchemaTables.map(table => table.name)

	return (
		<Dialog>
			<DialogTrigger
				render={
					<Button
						type="button"
						variant="outline"
						className="border-primary/20 bg-background/70 hover:bg-background"
					/>
				}
			>
				{triggerLabel}
			</DialogTrigger>
			<DialogContent className="psms-story-modal border-border/80 w-[min(780px,calc(100vw-2rem))] !max-w-none rounded-2xl shadow-[0_20px_50px_-30px_rgba(20,26,78,0.45)]">
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>GAM-aligned user story and acceptance checks.</DialogDescription>
				</DialogHeader>
				<div className="max-h-[70vh] space-y-3 overflow-y-auto pr-2 text-sm">
					{regulatoryBasis && (
						<p>
							<span className="font-semibold">Basis:</span> {regulatoryBasis}
						</p>
					)}
					{normalizedSchemaTables.length > 0 && (
						<div>
							<p className="font-semibold">Schema Tables:</p>
							<div className="mt-2 space-y-3">
								{normalizedSchemaTables.map(table => (
									<div key={table.name} className="overflow-x-auto rounded-md border">
										<div className="bg-muted/30 border-b px-3 py-2 text-xs font-semibold">
											{table.name}
										</div>
										<table className="min-w-full border-collapse text-xs">
											<thead className="bg-muted/40">
												<tr>
													<th className="border px-2 py-1 text-left">Column</th>
													<th className="border px-2 py-1 text-left">Data Type</th>
													<th className="border px-2 py-1 text-left">Nullable</th>
												</tr>
											</thead>
											<tbody>
												{table.columns.map(column => (
													<tr key={`${table.name}-${column.name}`}>
														<td className="border px-2 py-1 font-medium">{column.name}</td>
														<td className="text-muted-foreground border px-2 py-1">
															{column.dataType}
														</td>
														<td className="text-muted-foreground border px-2 py-1">
															{typeof column.nullable === "boolean"
																? column.nullable
																	? "Yes"
																	: "No"
																: "-"}
														</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								))}
							</div>
						</div>
					)}
					<div>
						<p className="font-semibold">Recommended File Structure:</p>
						<div className="bg-muted/20 mt-2 overflow-x-auto rounded-md border p-3 text-xs">
							<p>{`apps/web/app/(site)/reports/${moduleFolder}/components/`}</p>
							<p>{`apps/web/app/(site)/reports/${moduleFolder}/page.tsx`}</p>
							<p>{`apps/backend/src/modules/${moduleFolder}/${moduleFolder}.controller.ts`}</p>
							<p>{`apps/backend/src/modules/${moduleFolder}/${moduleFolder}.service.ts`}</p>
							<p>{`apps/backend/src/modules/${moduleFolder}/${moduleFolder}.repository.ts`}</p>
							<p>{`packages/db/src/schema.ts (${schemaTableNames.join(", ") || "table definitions"})`}</p>
							<p>{`packages/db/src/seed.ts (${schemaTableNames.join(", ") || "table seed data"})`}</p>
						</div>
					</div>
					<p>{story}</p>
					{acceptanceChecks.length > 0 && (
						<ul className="text-muted-foreground list-disc space-y-1 pl-5">
							{acceptanceChecks.map(item => (
								<li key={item}>{item}</li>
							))}
						</ul>
					)}
				</div>
			</DialogContent>
		</Dialog>
	)
}
