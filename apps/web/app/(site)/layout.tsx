import { redirect } from "next/navigation"

import { BarcodeScannerFab } from "@/core/components/barcode-scanner/barcode-scanner-fab"
import { HeaderSearch } from "@/core/components/header/header-search"
import { NotificationsModal } from "@/core/components/header/notifications-modal"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
} from "@/core/components/ui/breadcrumb"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import { getSession } from "@/services/better-auth/auth-server"

export default async function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode
}>) {
	const session = await getSession()

	if (!session) {
		redirect("/login")
	}

	if (requiresPasswordChange(session.user)) {
		redirect("/force-password-change")
	}

	return (
		<SidebarProvider>
			<AppSidebar session={session} />
			<SidebarInset className="bg-transparent">
				<header className="border-border/70 bg-background/80 sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b backdrop-blur-md">
					<div className="flex w-full items-center justify-between px-4 md:px-6">
						<div className="flex items-center gap-2">
							<SidebarTrigger className="border-border/70 bg-card -ml-1 border shadow-sm" />
							<Separator
								orientation="vertical"
								className="mr-2 h-4 data-[orientation=vertical]:w-px"
							/>
							<Breadcrumb>
								<BreadcrumbList>
									<BreadcrumbItem className="hidden md:block">
										<BreadcrumbLink href="/">Home</BreadcrumbLink>
									</BreadcrumbItem>
									<BreadcrumbItem>
										<BreadcrumbPage>Dashboard</BreadcrumbPage>
									</BreadcrumbItem>
								</BreadcrumbList>
							</Breadcrumb>
						</div>
						<HeaderSearch />
						<div className="border-border/70 bg-card/85 flex items-center gap-2 rounded-full border px-2 py-1 shadow-sm">
							<NotificationsModal />
						</div>
					</div>
				</header>
				{children}
				<BarcodeScannerFab />
			</SidebarInset>
		</SidebarProvider>
	)
}
