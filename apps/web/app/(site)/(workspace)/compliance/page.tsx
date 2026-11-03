import Link from "next/link"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"

export default function CompliancePage() {
	return (
		<PsmsModulePage
			title="Compliance"
			description="Access guidance and resources for your accounting compliance requirements."
		>
			<Card>
				<CardContent className="flex min-h-80 flex-col items-center justify-center gap-5 px-6 py-12 text-center sm:py-16">
					<div className="bg-primary/5 text-primary flex size-16 items-center justify-center rounded-2xl border">
						<svg
							aria-hidden="true"
							width="28"
							height="28"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M12 2L2 7l10 5 10-5-10-5z" />
							<path d="M2 17l10 5 10-5" />
							<path d="M2 12l10 5 10-5" />
						</svg>
					</div>
					<Badge variant="outline">Coming soon</Badge>
					<div className="max-w-md space-y-2">
						<h2 className="text-xl font-semibold tracking-tight">This page is being prepared</h2>
						<p className="text-muted-foreground text-sm leading-relaxed">
							This section is currently being built. Check back soon for compliance resources in
							Quanby Computerized Accounting System.
						</p>
					</div>
					<div className="flex flex-wrap justify-center gap-3">
						<Link href="/">
							<Button>Back to Home</Button>
						</Link>
						<Link href="/login">
							<Button variant="outline">Sign In</Button>
						</Link>
					</div>
				</CardContent>
			</Card>
		</PsmsModulePage>
	)
}
