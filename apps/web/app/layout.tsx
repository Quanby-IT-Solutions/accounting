import type { Metadata, Viewport } from "next"

import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import { BreakpointIndicator } from "@/core/components/breakpoint-indicator"
import { Toaster } from "@/core/components/ui/sonner"
import { ThemeProvider } from "@/core/context/theme-provider"
import { AuthProvider } from "@/services/better-auth/context/auth-provider"
import { QueryProvider } from "@/services/tanstack-query/provider"

import "@/core/styles/globals.css"
import "@/services/orpc/orpc-server"

export const metadata: Metadata = {
	title: PRODUCT_IDENTITY,
	description: `${PRODUCT_IDENTITY} powered by Quanby Solutions Inc`,
	applicationName: PRODUCT_IDENTITY,
	icons: {
		icon: [
			{ url: "/quanby-e-invoicing-mark.svg", type: "image/svg+xml" },
			{ url: "/favicon.ico", sizes: "48x48" },
		],
		apple: { url: "/quanby-e-invoicing-apple-touch-icon.png", sizes: "180x180" },
	},
}

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	interactiveWidget: "resizes-content",
}

export const revalidate = 60

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body suppressHydrationWarning className="antialiased">
				<AuthProvider>
					<QueryProvider>
						<ThemeProvider
							attribute="class"
							defaultTheme="system"
							enableSystem
							disableTransitionOnChange
						>
							{/* No Next.js template header/logo here. Only app content below. */}
							<BreakpointIndicator />
							{children}
							<Toaster richColors closeButton />
						</ThemeProvider>
					</QueryProvider>
				</AuthProvider>
			</body>
		</html>
	)
}
