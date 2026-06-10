import { PageEnterShell } from "@/core/components/page-enter-shell"

export default function HomeTemplate({ children }: { children: React.ReactNode }) {
	return (
		<PageEnterShell mode="shell-only" className="w-full">
			{children}
		</PageEnterShell>
	)
}
