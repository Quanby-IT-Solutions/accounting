"use client"

import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import { Button } from "@/core/components/ui/button"

export default function SiteError({ retry }: { retry: () => void }) {
	return (
		<main className="bg-background text-foreground flex min-h-svh items-center justify-center px-6 py-16">
			<div className="border-border bg-card w-full max-w-md rounded-2xl border p-8 text-center shadow-sm">
				<p className="text-primary mb-3 text-sm font-semibold">{PRODUCT_IDENTITY}</p>
				<h1 className="text-xl font-semibold">We couldn’t load this page</h1>
				<p className="text-muted-foreground mt-3 text-sm leading-relaxed" role="status">
					The connection may be temporarily unavailable. Try again to reload this page.
				</p>
				<Button className="mt-6" onClick={retry}>
					Try again
				</Button>
			</div>
		</main>
	)
}
