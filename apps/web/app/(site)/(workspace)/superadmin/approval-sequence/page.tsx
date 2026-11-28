"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { APPROVAL_DESIGNATIONS, isSuperAdministrator } from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { APP_ROLE_OPTIONS, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs } from "@/services/orpc/contract-types"
import {
	useActivateApprovalSequenceMutation,
	useApprovalSequencesQuery,
	useUpsertApprovalSequenceMutation,
} from "@/features/approvals/api/use-approval-sequence"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

type ApprovalDocumentType = V1Inputs["approvalSequence"]["upsert"]["documentType"]
type ApprovalRole = V1Inputs["approvalSequence"]["upsert"]["steps"][number]["assigneeRole"]
type ApprovalDesignation = (typeof APPROVAL_DESIGNATIONS)[number]

const docTypeOptions: ApprovalDocumentType[] = ["PR", "RIS", "IAR", "WMR", "PERMIT", "BUDGET"]
const roleOptions = APP_ROLE_OPTIONS

function getDefaultAssigneeRole(_documentType: ApprovalDocumentType): ApprovalRole {
	return "super_administrator"
}

function getDefaultDesignation(sequenceNo: number): ApprovalDesignation {
	if (sequenceNo <= 1) return "Manager"
	if (sequenceNo === 2) return "Accountant"
	return "Owner"
}

export default function ApprovalSequencePage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	const [documentType, setDocumentType] = useState<ApprovalDocumentType>("PR")
	const [name, setName] = useState("PR Approval Sequence")
	const [description, setDescription] = useState("")
	const [steps, setSteps] = useState<
		Array<{
			sequenceNo: number
			assigneeRole: ApprovalRole
			designationLabel: ApprovalDesignation
			minApprovalsRequired: number
			isRequired: boolean
			canReturn: boolean
			canReject: boolean
			slaHours: string
		}>
	>([
		{
			sequenceNo: 1,
			assigneeRole: "super_administrator",
			designationLabel: "Manager",
			minApprovalsRequired: 1,
			isRequired: true,
			canReturn: true,
			canReject: true,
			slaHours: "",
		},
	])

	const [hydratedDraft, setHydratedDraft] = useState<{
		documentType: ApprovalDocumentType
		snapshot: string
	} | null>(null)
	const draftSnapshot = JSON.stringify({ name, description, steps })
	const sequencesQuery = useApprovalSequencesQuery()
	const upsertMutation = useUpsertApprovalSequenceMutation()
	const activateMutation = useActivateApprovalSequenceMutation()

	const activeSequence = useMemo(
		() =>
			(sequencesQuery.data ?? []).find(
				sequence => sequence.documentType === documentType && sequence.isActive
			) ?? null,
		[documentType, sequencesQuery.data]
	)

	useEffect(() => {
		if (!sequencesQuery.isSuccess || sequencesQuery.isFetching || sequencesQuery.isError) return
		if (hydratedDraft?.documentType === documentType && draftSnapshot !== hydratedDraft.snapshot)
			return
		const nextName = activeSequence?.name ?? `${documentType} Approval Sequence`
		const nextDescription = activeSequence?.description ?? ""
		const nextSteps = activeSequence
			? activeSequence.steps.map(step => ({
					sequenceNo: step.sequenceNo,
					assigneeRole: step.assigneeRole,
					designationLabel: (step.designationLabel ||
						getDefaultDesignation(step.sequenceNo)) as ApprovalDesignation,
					minApprovalsRequired: step.minApprovalsRequired,
					isRequired: step.isRequired,
					canReturn: step.canReturn,
					canReject: step.canReject,
					slaHours: step.slaHours ? String(step.slaHours) : "",
				}))
			: [
					{
						sequenceNo: 1,
						assigneeRole: getDefaultAssigneeRole(documentType),
						designationLabel: getDefaultDesignation(1),
						minApprovalsRequired: 1,
						isRequired: true,
						canReturn: true,
						canReject: true,
						slaHours: "",
					},
				]
		const nextSnapshot = JSON.stringify({
			name: nextName,
			description: nextDescription,
			steps: nextSteps,
		})
		if (hydratedDraft?.documentType === documentType && hydratedDraft.snapshot === nextSnapshot)
			return
		setName(nextName)
		setDescription(nextDescription)
		setSteps(nextSteps)
		setHydratedDraft({ documentType, snapshot: nextSnapshot })
	}, [
		activeSequence,
		documentType,
		hydratedDraft,
		draftSnapshot,
		sequencesQuery.isSuccess,
		sequencesQuery.isFetching,
		sequencesQuery.isError,
	])

	function addStep() {
		setSteps(prev => [
			...prev,
			{
				sequenceNo: prev.length + 1,
				assigneeRole: getDefaultAssigneeRole(documentType),
				designationLabel: getDefaultDesignation(prev.length + 1),
				minApprovalsRequired: 1,
				isRequired: true,
				canReturn: true,
				canReject: true,
				slaHours: "",
			},
		])
	}

	function removeStep(index: number) {
		setSteps(prev =>
			prev.filter((_, i) => i !== index).map((step, i) => ({ ...step, sequenceNo: i + 1 }))
		)
	}

	async function saveSequence() {
		if (!name.trim()) {
			toast.error("Sequence name is required.")
			return
		}
		if (steps.length === 0) {
			toast.error("Add at least one approval step.")
			return
		}
		const loadingId = toast.loading("Saving approval sequence...")
		const submittedSnapshot = draftSnapshot
		const submittedDocumentType = documentType
		try {
			await upsertMutation.mutateAsync({
				documentType,
				name: name.trim(),
				description: description.trim() || undefined,
				isActive: true,
				steps: steps.map((step, index) => ({
					sequenceNo: index + 1,
					assigneeRole: step.assigneeRole,
					designationLabel: step.designationLabel,
					minApprovalsRequired: Math.max(1, step.minApprovalsRequired),
					isRequired: step.isRequired,
					canReturn: step.canReturn,
					canReject: step.canReject,
					slaHours: step.slaHours.trim() ? Number(step.slaHours) : null,
				})),
			})
			setHydratedDraft(previous =>
				previous?.documentType === submittedDocumentType
					? { ...previous, snapshot: submittedSnapshot }
					: previous
			)
			toast.success("Approval sequence saved and activated.", { id: loadingId })
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to save sequence.", {
				id: loadingId,
			})
		}
	}

	async function activateSequence(workflowId: number, type: ApprovalDocumentType) {
		const loadingId = toast.loading("Activating approval sequence...")
		try {
			await activateMutation.mutateAsync({
				documentType: type,
				workflowId,
			})
			toast.success("Approval sequence activated.", { id: loadingId })
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to activate sequence.", {
				id: loadingId,
			})
		}
	}

	if (isSessionLoading || sequencesQuery.isLoading) {
		return (
			<PsmsModulePage
				title="Approval Sequence"
				description="Configure role-based approval routing for core documents."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!isSuperAdministrator(currentRole)) {
		return (
			<PsmsModulePage
				title="Approval Sequence"
				description="Configure assignment and designation-based approval routing for core documents."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					Only Super Administrator accounts can manage approval sequence settings.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Approval Sequence"
			description="Manage assignee-role and designation approval steps for procurement, permits, and budget workflows."
		>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-3 md:grid-cols-3">
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								Document Type
							</label>
							<select
								value={documentType}
								onChange={event => setDocumentType(event.target.value as ApprovalDocumentType)}
								className="w-full rounded-md border px-3 py-2 text-sm"
							>
								{docTypeOptions.map(option => (
									<option key={option} value={option}>
										{option}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">Name</label>
							<input
								value={name}
								onChange={event => setName(event.target.value)}
								className="w-full rounded-md border px-3 py-2 text-sm"
								placeholder="Workflow name"
							/>
						</div>
						<div>
							<label className="text-muted-foreground mb-1 block text-xs font-medium">
								Description
							</label>
							<input
								value={description}
								onChange={event => setDescription(event.target.value)}
								className="w-full rounded-md border px-3 py-2 text-sm"
								placeholder="Optional description"
							/>
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Step</th>
									<th className="px-3 py-2 text-left">Assignee Role</th>
									<th className="px-3 py-2 text-left">Designation</th>
									<th className="px-3 py-2 text-left">Min Approvals</th>
									<th className="px-3 py-2 text-left">SLA (hrs)</th>
									<th className="px-3 py-2 text-left">Flags</th>
									<th className="px-3 py-2 text-left">Action</th>
								</tr>
							</thead>
							<tbody className="dark:divide-border divide-y divide-gray-100">
								{steps.map((step, index) => (
									<tr key={`step-${index}`}>
										<td className="px-3 py-2">{index + 1}</td>
										<td className="px-3 py-2">
											<select
												value={step.assigneeRole}
												onChange={event =>
													setSteps(prev =>
														prev.map((row, rowIndex) =>
															rowIndex === index
																? {
																		...row,
																		assigneeRole: event.target.value as ApprovalRole,
																	}
																: row
														)
													)
												}
												className="rounded-md border px-2 py-1 text-xs"
											>
												{roleOptions.map(role => (
													<option key={role.value} value={role.value}>
														{role.label}
													</option>
												))}
											</select>
										</td>
										<td className="px-3 py-2">
											<select
												value={step.designationLabel}
												onChange={event =>
													setSteps(prev =>
														prev.map((row, rowIndex) =>
															rowIndex === index
																? {
																		...row,
																		designationLabel: event.target.value as ApprovalDesignation,
																	}
																: row
														)
													)
												}
												className="rounded-md border px-2 py-1 text-xs"
											>
												{APPROVAL_DESIGNATIONS.map(designation => (
													<option key={designation} value={designation}>
														{designation}
													</option>
												))}
											</select>
										</td>
										<td className="px-3 py-2">
											<input
												type="number"
												min={1}
												value={step.minApprovalsRequired}
												onChange={event =>
													setSteps(prev =>
														prev.map((row, rowIndex) =>
															rowIndex === index
																? {
																		...row,
																		minApprovalsRequired: Number(event.target.value) || 1,
																	}
																: row
														)
													)
												}
												className="w-20 rounded-md border px-2 py-1 text-xs"
											/>
										</td>
										<td className="px-3 py-2">
											<input
												type="number"
												min={1}
												value={step.slaHours}
												onChange={event =>
													setSteps(prev =>
														prev.map((row, rowIndex) =>
															rowIndex === index ? { ...row, slaHours: event.target.value } : row
														)
													)
												}
												className="w-24 rounded-md border px-2 py-1 text-xs"
												placeholder="optional"
											/>
										</td>
										<td className="px-3 py-2 text-xs">
											<label className="mr-2 inline-flex items-center gap-1">
												<input
													type="checkbox"
													checked={step.isRequired}
													onChange={event =>
														setSteps(prev =>
															prev.map((row, rowIndex) =>
																rowIndex === index
																	? { ...row, isRequired: event.target.checked }
																	: row
															)
														)
													}
												/>
												Required
											</label>
											<label className="mr-2 inline-flex items-center gap-1">
												<input
													type="checkbox"
													checked={step.canReturn}
													onChange={event =>
														setSteps(prev =>
															prev.map((row, rowIndex) =>
																rowIndex === index
																	? { ...row, canReturn: event.target.checked }
																	: row
															)
														)
													}
												/>
												Return
											</label>
											<label className="inline-flex items-center gap-1">
												<input
													type="checkbox"
													checked={step.canReject}
													onChange={event =>
														setSteps(prev =>
															prev.map((row, rowIndex) =>
																rowIndex === index
																	? { ...row, canReject: event.target.checked }
																	: row
															)
														)
													}
												/>
												Reject
											</label>
										</td>
										<td className="px-3 py-2">
											<Button
												type="button"
												size="sm"
												variant="outline"
												disabled={steps.length <= 1}
												onClick={() => removeStep(index)}
											>
												Remove
											</Button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</RecordTableViewport>

					<div className="mt-3 flex gap-2">
						<Button type="button" variant="outline" onClick={addStep}>
							Add Step
						</Button>
						<Button
							type="button"
							onClick={() => void saveSequence()}
							disabled={upsertMutation.isPending}
						>
							Save Sequence
						</Button>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h3 className="mb-3 text-sm font-semibold">Existing Workflows</h3>
					<RecordTableViewport className="">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Document</th>
									<th className="px-3 py-2 text-left">Name</th>
									<th className="px-3 py-2 text-left">Steps</th>
									<th className="px-3 py-2 text-left">Active</th>
									<th className="px-3 py-2 text-left">Action</th>
								</tr>
							</thead>
							<tbody className="dark:divide-border divide-y divide-gray-100">
								{(sequencesQuery.data ?? []).map(sequence => (
									<tr key={`workflow-${sequence.id}`}>
										<td className="px-3 py-2">{sequence.documentType}</td>
										<td className="px-3 py-2">
											<p>{sequence.name}</p>
											<p className="text-muted-foreground text-xs">
												{sequence.description || "No description"}
											</p>
										</td>
										<td className="px-3 py-2">{sequence.steps.length}</td>
										<td className="px-3 py-2">
											{sequence.isActive ? (
												<span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
													Active
												</span>
											) : (
												<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
													Inactive
												</span>
											)}
										</td>
										<td className="px-3 py-2">
											<RowActionsMenu label={`Actions for ${sequence.name}`}>
												<Button
													type="button"
													size="sm"
													variant="outline"
													disabled={sequence.isActive || activateMutation.isPending}
													onClick={() => void activateSequence(sequence.id, sequence.documentType)}
												>
													Activate
												</Button>
											</RowActionsMenu>
										</td>
									</tr>
								))}
								{(sequencesQuery.data ?? []).length === 0 && (
									<tr>
										<td colSpan={5} className="text-muted-foreground px-3 py-6 text-center text-sm">
											No approval workflows yet. Create the first sequence above.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>
		</PsmsModulePage>
	)
}
