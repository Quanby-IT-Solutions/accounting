import { Suspense } from "react"
import { notFound } from "next/navigation"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { getSetupCompletionState } from "@/core/lib/setup-completion"
import {
	BIR_FORM_CATALOG,
	getBirFormCatalogEntry,
	getCompanyBirFormGroups,
	isBirFormSlug,
	type BirFormSlug,
} from "@/features/accounting-fmis/bir-form-catalog"
import { BirDeadlinePreview } from "@/features/bir-compliance/bir-deadline-preview"

import { Bir0605Workspace } from "../0605-workspace"
import { Bir0619FWorkspace } from "../0619-f-workspace"
import { Bir1601FQWorkspace } from "../1601-fq-workspace"
import { Bir1604FWorkspace } from "../1604-f-workspace"
import { Bir1701QWorkspace } from "../1701q-workspace"
import { Bir1702ExWorkspace } from "../1702-ex-workspace"
import { Bir1702MxWorkspace } from "../1702-mx-workspace"
import { Bir1702RtWorkspace } from "../1702-rt-workspace"
import { Bir2000DstWorkspace } from "../2000-dst-workspace"
import { Bir2550QWorkspace } from "../2550q-workspace"
import { Bir2551QWorkspace } from "../2551q-workspace"
import { BirFormsWorkspace } from "../bir-forms-workspace"

export function generateStaticParams() {
	return BIR_FORM_CATALOG.map(form => ({ formSlug: form.slug }))
}

export default async function BirFormPage({
	params,
	searchParams,
}: {
	params: Promise<{ formSlug: string }>
	searchParams?: Promise<{ reportRunId?: string | string[] }>
}) {
	const { formSlug } = await params
	if (!isBirFormSlug(formSlug)) notFound()
	const state = await getSetupCompletionState()
	const rawReportId = (await searchParams)?.reportRunId
	const parsedReportId =
		typeof rawReportId === "string" && /^\d+$/.test(rawReportId) ? Number(rawReportId) : undefined
	const initialReportRunId =
		parsedReportId && Number.isSafeInteger(parsedReportId) ? parsedReportId : undefined
	if (
		!getCompanyBirFormGroups(state.registeredBirForms ?? []).some(group =>
			group.forms.some(form => form.slug === formSlug)
		)
	)
		notFound()
	return (
		<>
			{formSlug !== "2551q" && formSlug !== "1701q" && (
				<BirDeadlinePreview formType={getBirFormCatalogEntry(formSlug).formNo} />
			)}
			{renderWorkspace(formSlug, initialReportRunId)}
		</>
	)
}

function renderWorkspace(formSlug: BirFormSlug, initialReportRunId?: number) {
	if (formSlug === "0619-f") return <Bir0619FWorkspace />
	if (formSlug === "1601-fq") return <Bir1601FQWorkspace />
	if (formSlug === "1604-f") return <Bir1604FWorkspace />
	if (formSlug === "1702-ex") return <Bir1702ExWorkspace />
	if (formSlug === "1702-mx") return <Bir1702MxWorkspace />
	if (formSlug === "1702-rt") return <Bir1702RtWorkspace />
	if (formSlug === "2000-dst") return <Bir2000DstWorkspace />
	if (formSlug === "0619-e") {
		return (
			<Suspense fallback={<WorkspacePageSkeleton pathname="/accounting/bir-forms/0619-e" />}>
				<BirFormsWorkspace formSlug={formSlug} />
			</Suspense>
		)
	}
	if (formSlug === "0605") {
		return (
			<Suspense fallback={<WorkspacePageSkeleton pathname="/accounting/bir-forms/0605" />}>
				<Bir0605Workspace />
			</Suspense>
		)
	}
	if (formSlug === "2550q") return <Bir2550QWorkspace />
	if (formSlug === "2551q") return <Bir2551QWorkspace initialReportRunId={initialReportRunId} />
	if (formSlug === "1701q") return <Bir1701QWorkspace />

	return (
		<Suspense
			fallback={<WorkspacePageSkeleton pathname={`/accounting/bir-forms/${formSlug}`} />}
		>
			<BirFormsWorkspace formSlug={formSlug} />
		</Suspense>
	)
}
