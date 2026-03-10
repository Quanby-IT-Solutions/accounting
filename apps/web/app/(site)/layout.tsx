import { redirect } from "next/navigation"

import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { MessagingModal } from "@/core/components/header/messaging-modal"
import { NotificationsModal } from "@/core/components/header/notifications-modal"
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
} from "@/core/components/ui/breadcrumb"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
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

	return (
		<SidebarProvider>
			<AppSidebar session={session} />
			<SidebarInset>
				<header className="flex h-16 shrink-0 items-center gap-2 border-b">
					<div className="flex w-full items-center justify-between px-4">
						<div className="flex items-center gap-2">
							<SidebarTrigger className="-ml-1" />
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
						<div className="flex items-center gap-2">
							<NotificationsModal />
							<MessagingModal />
						</div>
					</div>
				</header>
				{children}
			</SidebarInset>
		</SidebarProvider>
	)
}
