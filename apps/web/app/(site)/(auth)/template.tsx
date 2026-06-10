import { PageEnterShell } from "@/core/components/page-enter-shell"

export default function AuthTemplate({ children }: { children: React.ReactNode }) {
	return (
		<PageEnterShell mode="stagger" className="w-full">
			{children}
		</PageEnterShell>
	)
}
