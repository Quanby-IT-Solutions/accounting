"use client"

import { Button } from "@/core/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/core/components/ui/dialog"

type UserStoryModalProps = {
	title: string
	story: string
	regulatoryBasis?: string
	acceptanceChecks?: string[]
	triggerLabel?: string
}

export function UserStoryModal({
	title,
	story,
	regulatoryBasis,
	acceptanceChecks = [],
	triggerLabel = "View User Stories",
}: UserStoryModalProps) {
	return (
		<Dialog>
			<DialogTrigger
				render={<Button type="button" variant="outline" className="border-primary/20 bg-white/70 hover:bg-white" />}
			>
				{triggerLabel}
			</DialogTrigger>
			<DialogContent className="psms-story-modal w-[min(780px,calc(100vw-2rem))] !max-w-none rounded-2xl border-border/80 shadow-[0_20px_50px_-30px_rgba(20,26,78,0.45)]">
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>GAM-aligned user story and acceptance checks.</DialogDescription>
				</DialogHeader>
				<div className="space-y-3 text-sm">
					{regulatoryBasis && (
						<p>
							<span className="font-semibold">Basis:</span> {regulatoryBasis}
						</p>
					)}
					<p>{story}</p>
					{acceptanceChecks.length > 0 && (
						<ul className="list-disc space-y-1 pl-5 text-muted-foreground">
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
