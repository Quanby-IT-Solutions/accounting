import { PageEnterShell } from "@/core/components/page-enter-shell"

export default function SiteTemplate({ children }: { children: React.ReactNode }) {
	return (
		<PageEnterShell mode="stagger" className="flex min-w-0 flex-1 flex-col">
			{children}
		</PageEnterShell>
	)
}
