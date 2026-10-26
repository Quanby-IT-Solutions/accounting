"use client"

import { usePathname } from "next/navigation"

import { WorkspacePageSkeleton } from "./workspace-page-skeleton"

/** Inline loaders follow their page; route boundaries use a fixed destination path. */
export function WorkspaceRouteSkeleton({
	contentOnly = false,
	fallbackPathname = "/dashboard",
}: {
	contentOnly?: boolean
	fallbackPathname?: string
}) {
	const pathname = usePathname()
	return <WorkspacePageSkeleton pathname={pathname || fallbackPathname} contentOnly={contentOnly} />
}
