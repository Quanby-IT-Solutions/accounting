import { WorkspaceRouteSkeleton } from "@/core/components/loading/workspace-route-skeleton"

export function ModuleLoadingSkeleton({ contentOnly = true }: { contentOnly?: boolean } = {}) {
	return <WorkspaceRouteSkeleton contentOnly={contentOnly} />
}
