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
}

export function ModuleHeaderActions({
	createLabel,
	onCreate,
	storyTitle,
	story,
	regulatoryBasis,
	acceptanceChecks,
}: ModuleHeaderActionsProps) {
	return (
		<div className="flex flex-wrap items-center justify-end gap-2 md:gap-2.5">
			<UserStoryModal
				title={storyTitle}
				story={story}
				regulatoryBasis={regulatoryBasis}
				acceptanceChecks={acceptanceChecks}
			/>
			<Button type="button" onClick={onCreate} className="shadow-sm">
				{createLabel}
			</Button>
		</div>
	)
}
