"use client"

import { useEffect, useRef } from "react"
import type { Route } from "next"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"
import { CorrectionsNotice } from "@/features/landing/components/marketing-onboarding-corrections"

import { branchItemLabels } from "../lib/branch-requests"

const BRANCHES = "/settings/branches"

/**
 * The branches table lists the open requests. This keeps it current while a
 * request waits, asks before cancelling one and shows requested corrections.
 */
export function BranchRequestsPanel() {
	const pathname = usePathname()
	const cancelId = useSearchParams().get("cancel")
	const router = useRouter()
	const queryClient = useQueryClient()
	const workspace = useOptionalBranchWorkspaces()
	const onBranches = pathname === BRANCHES
	const directory = useQuery({
		...orpc.einvoiceFunctional.branchDirectory.queryOptions(),
		enabled: onBranches,
	})
	const canRequest =
		onBranches && directory.data?.canWrite === true && directory.data.approvalRequired === true
	const list = useQuery({
		...orpc.branchRequests.list.queryOptions(),
		enabled: canRequest,
		refetchInterval: query => (query.state.data?.length ? 30_000 : false),
		retry: false,
	})
	const cancel = useMutation(orpc.branchRequests.cancel.mutationOptions())
	const requests = canRequest ? (list.data ?? []) : []

	// A decided or changed request changes the table, and an approved one adds a branch.
	const state = list.data?.map(request => `${request.id}:${request.version}`).join()
	const previous = useRef(state)
	useEffect(() => {
		const changed = previous.current !== undefined && state !== previous.current
		previous.current = state
		if (!changed) return
		void queryClient.invalidateQueries({
			queryKey: orpc.einvoiceFunctional.branchDirectory.key(),
		})
		void workspace?.refreshDirectory().catch(() => undefined)
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only when the list changes
	}, [state])

	const cancelling = requests.find(request => request.id === cancelId)
	const correction = requests.find(request => request.status === "changes_requested")
	const closeCancel = () => router.replace(BRANCHES as Route)

	return (
		<>
			{cancel.isError ? (
				<p
					role="alert"
					className="text-destructive mx-auto w-full max-w-7xl px-4 pt-6 text-sm sm:px-6"
				>
					{getApiErrorMessage(cancel.error, "The request could not be cancelled.")}
				</p>
			) : null}
			{correction && !cancelling ? (
				<CorrectionsNotice
					// Opens again only for a new round of corrections.
					key={`${correction.id}:${correction.version}`}
					subject={`request for ${correction.details.name}`}
					items={correction.corrections.map(entry => ({
						...entry,
						label: branchItemLabels[entry.item],
					}))}
					note={correction.reviewNote}
					onStart={() => router.push(`${BRANCHES}/request?id=${correction.id}` as Route)}
				/>
			) : null}
			<AlertDialog
				open={cancelling !== undefined}
				onOpenChange={open => {
					if (!open) closeCancel()
				}}
			>
				<AlertDialogContent className="data-[size=default]:sm:max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-semibold">
							Cancel this branch request?
						</AlertDialogTitle>
						<AlertDialogDescription>
							We’ll stop reviewing {cancelling?.details.name}. To send it later, you’ll make a new
							request.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="-mx-4 -mb-4">
						<AlertDialogCancel>Keep request</AlertDialogCancel>
						<AlertDialogAction
							disabled={cancel.isPending}
							onClick={() => {
								if (!cancelling) return
								const { id, version } = cancelling
								cancel.mutate({ id, version }, { onSettled: () => void list.refetch() })
								closeCancel()
							}}
						>
							Cancel request
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	)
}
