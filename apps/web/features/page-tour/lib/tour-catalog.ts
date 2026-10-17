import { ACCOUNTING_TOURS } from "./accounting-tours"
import type { PageTourDefinition } from "./tour-types"
import { WORKSPACE_TOURS } from "./workspace-tours"

export const PAGE_TOURS: Readonly<Record<string, PageTourDefinition>> = {
	...WORKSPACE_TOURS,
	...ACCOUNTING_TOURS,
}

export function getPageTour(pathname: string) {
	const path = pathname.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/"
	return PAGE_TOURS[path]
}
