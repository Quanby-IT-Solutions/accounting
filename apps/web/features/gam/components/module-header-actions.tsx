"use client"

import { Button } from "@/core/components/ui/button"
import { UserStoryModal } from "@/features/gam/components/user-story-modal"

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

export function ModuleHeaderActions({
	createLabel,
	onCreate,
	storyTitle,
	story,
	regulatoryBasis,
	acceptanceChecks,
	schemaReference = "gam_page_collections (module-scoped collection state)",
	schemaColumns = [],
	schemaTables,
}: ModuleHeaderActionsProps) {
	return (
		<div className="flex flex-wrap items-center justify-end gap-2 md:gap-2.5">
			<UserStoryModal
				title={storyTitle}
				story={story}
				regulatoryBasis={regulatoryBasis}
				acceptanceChecks={acceptanceChecks}
				schemaReference={schemaReference}
				schemaColumns={schemaColumns}
				schemaTables={schemaTables}
			/>
			<Button type="button" onClick={onCreate} className="shadow-sm">
				{createLabel}
			</Button>
		</div>
	)
}
