import type { Metadata, Viewport } from "next"

import { BRAND_IDENTITY, BRAND_NAME } from "@repo/contracts/product-identity"

import { BreakpointIndicator } from "@/core/components/breakpoint-indicator"
import { InvoiceLoaderHandoff } from "@/core/components/loading/invoice-loader-handoff"
import { Toaster } from "@/core/components/ui/sonner"
import { ThemeProvider } from "@/core/context/theme-provider"
import { AuthProvider } from "@/services/better-auth/context/auth-provider"
import { QueryProvider } from "@/services/tanstack-query/provider"

import "@/core/styles/globals.css"
import "@/services/orpc/orpc-server"

export const metadata: Metadata = {
	title: BRAND_IDENTITY,
	description: `${BRAND_IDENTITY} powered by Quanby Solutions Inc`,
	applicationName: BRAND_NAME,
	icons: {
		icon: [
			{ url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
			{ url: "/invoices-ph-icons/favicon.svg", type: "image/svg+xml", sizes: "any" },
		],
		apple: { url: "/invoices-ph-icons/apple-touch-icon-180.png", sizes: "180x180" },
	},
}

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	interactiveWidget: "resizes-content",
	themeColor: "#0B3C2F",
}

export const revalidate = 60

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<link
					rel="preload"
					as="image"
					href="/brand/invoices-ph-loader.svg"
					media="(prefers-reduced-motion: no-preference)"
					fetchPriority="high"
				/>
			</head>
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
							<InvoiceLoaderHandoff />
							{children}
							<Toaster richColors closeButton />
						</ThemeProvider>
					</QueryProvider>
				</AuthProvider>
			</body>
		</html>
	)
}
