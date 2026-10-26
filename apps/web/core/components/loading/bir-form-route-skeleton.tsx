"use client"

import { useParams } from "next/navigation"

import { WorkspacePageSkeleton } from "./workspace-page-skeleton"

export function BirFormRouteSkeleton() {
	const { formSlug } = useParams<{ formSlug: string }>()
	return <WorkspacePageSkeleton pathname={`/accounting/bir-forms/${formSlug || "[formSlug]"}`} />
}
