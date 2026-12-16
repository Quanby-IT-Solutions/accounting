import type { ReactNode } from "react"

import { BranchRequestsPanel } from "@/features/branch-requests/components/branch-requests-panel"

export default function BranchesLayout({ children }: { children: ReactNode }) {
	return (
		<>
			<BranchRequestsPanel />
			{children}
		</>
	)
}
