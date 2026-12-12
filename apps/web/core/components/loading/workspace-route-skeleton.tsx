"use client"

import { usePathname } from "next/navigation"

import { InvoiceLogoLoader } from "./invoice-logo-loader"
import { WorkspacePageSkeleton } from "./workspace-page-skeleton"

/** Inline loaders follow their page; route boundaries use a fixed destination path. */
export function WorkspaceRouteSkeleton({
	contentOnly = false,
	fallbackPathname = "/dashboard",
	fullScreen = false,
}: {
	contentOnly?: boolean
	fallbackPathname?: string
	fullScreen?: boolean
}) {
	const pathname = usePathname()
	if (fullScreen) return <InvoiceLogoLoader />
	return <WorkspacePageSkeleton pathname={pathname || fallbackPathname} contentOnly={contentOnly} />
}
