"use client"

import { useId, useState } from "react"

import type { ApplicantApplication, ApplicantCorrection } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Textarea } from "@/core/components/ui/textarea"
import { cn } from "@/core/lib/utils"
import {
	documentTitle,
	requestedDocumentKinds,
} from "@/features/landing/components/marketing-onboarding-documents"

import {
	applicantStoreFields,
	applicantStoreSelection,
	detailLabels,
	detailText,
} from "../lib/application-labels"

type CorrectionItem = ApplicantCorrection["item"]
type Choice = { item: CorrectionItem; label: string; current: string }

/** Only what the applicant can still change in their form. */
const correctableDetails = [
	"legalName",
	"tradeName",
	"tin",
	"branchCode",
	"rdo",
	"address",
	"contactName",
	"position",
	"phone",
	"taxpayerSize",
	...applicantStoreFields,
	"categories",
	"notes",
] as const

export function CorrectionDialog<Item extends string>({
	sender = "applicant",
	groups,
	open,
	onOpenChange,
	onSend,
}: {
	sender?: string
	groups: { title: string; choices: { item: Item; label: string; current: string }[] }[]
	open: boolean
	onOpenChange: (open: boolean) => void
	onSend: (request: { corrections: { item: Item; remark?: string }[]; note?: string }) => void
}) {
	const [remarks, setRemarks] = useState<Partial<Record<string, string>>>({})
	const [note, setNote] = useState("")
	const noteId = useId()
	const chosen = groups
		.flatMap(group => group.choices)
		.filter(({ item }) => remarks[item] !== undefined)
	const empty = chosen.length === 0 && !note.trim()

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
				<DialogHeader className="border-b p-5 pr-14">
					<DialogTitle className="text-lg font-semibold">What needs to be corrected?</DialogTitle>
					<DialogDescription>
						Tick each item and say what’s wrong. The {sender} gets this by email and on their{" "}
						{sender === "applicant" ? "application" : "Branches"} page.
					</DialogDescription>
				</DialogHeader>
				<form
					className="flex min-h-0 flex-1 flex-col"
					onSubmit={event => {
						event.preventDefault()
						if (empty) return
						onSend({
							corrections: chosen.map(({ item }) => {
								const remark = remarks[item]?.trim()
								return remark ? { item, remark } : { item }
							}),
							note: note.trim() || undefined,
						})
					}}
				>
					<div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5">
						{groups.map(group => (
							<fieldset key={group.title} className="min-w-0">
								<legend className="mb-2 text-sm font-semibold">{group.title}</legend>
								<ul className="divide-border divide-y overflow-hidden rounded-xl border">
									{group.choices.map(({ item, label, current }) => {
										const remark = remarks[item]
										const ticked = remark !== undefined
										return (
											<li key={item} className={cn(ticked && "bg-muted/60")}>
												<label className="flex cursor-pointer items-start gap-3 px-4 py-3 text-sm">
													<Checkbox
														className="mt-0.5"
														checked={ticked}
														onCheckedChange={checked =>
															setRemarks(previous => {
																const { [item]: _removed, ...rest } = previous
																return checked ? { ...rest, [item]: "" } : rest
															})
														}
													/>
													<span className="min-w-0">
														<span className="block font-medium">{label}</span>
														<span className="text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">
															{current}
														</span>
													</span>
												</label>
												{ticked ? (
													<div className="pr-4 pb-3 pl-11">
														<Input
															value={remark}
															onChange={event => {
																const { value } = event.currentTarget
																setRemarks(previous => ({ ...previous, [item]: value }))
															}}
															onKeyDown={event => {
																// Enter would send the whole request half-written.
																if (event.key === "Enter") event.preventDefault()
															}}
															aria-label={`What’s wrong with ${label}`}
															placeholder="What’s wrong? (optional)"
															maxLength={300}
															autoFocus
															className="bg-background h-10"
														/>
													</div>
												) : null}
											</li>
										)
									})}
								</ul>
							</fieldset>
						))}
						<div className="space-y-2">
							<label htmlFor={noteId} className="block text-sm font-semibold">
								Other remarks <span className="text-muted-foreground font-normal">(optional)</span>
							</label>
							<Textarea
								id={noteId}
								value={note}
								onChange={event => setNote(event.currentTarget.value)}
								maxLength={1000}
								rows={3}
								placeholder={`Anything else the ${sender} should know`}
							/>
						</div>
					</div>
					<div className="bg-card flex flex-wrap items-center justify-end gap-2 border-t p-4">
						<p role="status" className="text-muted-foreground mr-auto text-sm max-sm:w-full">
							{chosen.length === 0
								? "No items selected"
								: `${chosen.length} ${chosen.length === 1 ? "item" : "items"} selected`}
						</p>
						<Button
							type="button"
							variant="outline"
							className="h-10 px-4"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" className="h-10 px-4" disabled={empty}>
							Send request
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	)
}

export function CorrectionRequestDialog({
	application,
	...dialog
}: {
	application: ApplicantApplication
	open: boolean
	onOpenChange: (open: boolean) => void
	onSend: (request: { corrections: ApplicantCorrection[]; note?: string }) => void
}) {
	const { details, documents } = application
	const reviewDetails = { ...details, ...applicantStoreSelection(details) }
	const groups: { title: string; choices: Choice[] }[] = [
		{
			title: "Business details",
			choices: correctableDetails.map(item => ({
				item,
				label: detailLabels[item],
				current: detailText(reviewDetails[item]) || "Not provided",
			})),
		},
		{
			title: "Documents",
			choices: requestedDocumentKinds(documents).map(item => ({
				item,
				label: documentTitle(item),
				current:
					documents
						.filter(document => document.kind === item)
						.map(document => document.name)
						.join(", ") || "Not uploaded",
			})),
		},
	]
	return <CorrectionDialog groups={groups} {...dialog} />
}
