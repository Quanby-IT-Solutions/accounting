import { Suspense } from "react"
import { notFound } from "next/navigation"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { BIR_FORM_CATALOG, isBirFormSlug } from "@/features/accounting-fmis/bir-form-catalog"

import { Bir0605Workspace } from "../0605-workspace"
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

export default async function BirFormPage({ params }: { params: Promise<{ formSlug: string }> }) {
	const { formSlug } = await params
	if (!isBirFormSlug(formSlug)) notFound()
	if (formSlug === "1702-ex") return <Bir1702ExWorkspace />
	if (formSlug === "1702-mx") return <Bir1702MxWorkspace />
	if (formSlug === "1702-rt") return <Bir1702RtWorkspace />
	if (formSlug === "2000-dst") return <Bir2000DstWorkspace />
	if (formSlug === "0605") {
		return (
			<Suspense fallback={<WorkspacePageSkeleton pathname="/accounting/bir-forms/0605" />}>
				<Bir0605Workspace />
			</Suspense>
		)
	}
	if (formSlug === "2550q") return <Bir2550QWorkspace />
	if (formSlug === "2551q") return <Bir2551QWorkspace />

	return <BirFormsWorkspace formSlug={formSlug} />
}
