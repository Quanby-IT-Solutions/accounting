"use client"

import { Button } from "@/core/components/ui/button"

type ModuleHeaderActionsProps = {
	createLabel: string
	onCreate: () => void
	storyTitle: string
	story: string
	regulatoryBasis?: string
	acceptanceChecks?: string[]
	schemaReference?: string
	schemaColumns?: Array<string | { name: string; dataType: string; nullable?: boolean }>
	schemaTables?: Array<{
		name: string
		columns: Array<string | { name: string; dataType: string; nullable?: boolean }>
	}>
}

export function ModuleHeaderActions({ createLabel, onCreate }: ModuleHeaderActionsProps) {
	return (
		<div className="flex flex-wrap items-center justify-end gap-2 md:gap-2.5">
			<Button type="button" onClick={onCreate}>
				{createLabel}
			</Button>
		</div>
	)
}
