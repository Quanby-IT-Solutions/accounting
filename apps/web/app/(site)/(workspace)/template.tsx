import { PageEnterShell } from "@/core/components/page-enter-shell"
import { BranchNumberingPrompt } from "@/features/branch-workspaces/components/branch-numbering-prompt"

export default function SiteTemplate({ children }: { children: React.ReactNode }) {
	return (
		<PageEnterShell className="flex min-w-0 flex-1 flex-col">
			<BranchNumberingPrompt />
			{children}
		</PageEnterShell>
	)
}
