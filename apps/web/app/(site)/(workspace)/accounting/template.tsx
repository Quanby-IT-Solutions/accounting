import { PageEnterShell } from "@/core/components/page-enter-shell"

export default function AccountingTemplate({ children }: { children: React.ReactNode }) {
	return <PageEnterShell className="flex min-w-0 flex-1 flex-col">{children}</PageEnterShell>
}
