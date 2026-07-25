import { notFound } from "next/navigation"

import { BIR_FORM_CATALOG, isBirFormSlug } from "@/features/accounting-fmis/bir-form-catalog"

import { BirFormsWorkspace } from "../bir-forms-workspace"

export function generateStaticParams() {
	return BIR_FORM_CATALOG.map(form => ({ formSlug: form.slug }))
}

export default async function BirFormPage({ params }: { params: Promise<{ formSlug: string }> }) {
	const { formSlug } = await params
	if (!isBirFormSlug(formSlug)) notFound()

	return <BirFormsWorkspace formSlug={formSlug} />
}
