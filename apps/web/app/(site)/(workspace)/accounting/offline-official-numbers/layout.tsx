import type { ReactNode } from "react"
import Link from "next/link"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { OfflineNumberReservationPanel } from "@/features/offline/components/offline-number-reservation-panel"

export default function OfflineOfficialNumbersLayout({ children }: { children: ReactNode }) {
	return (
		<PsmsModulePage
			title="Offline invoice number pool"
			description="Review invoice number ranges and check the reservations for an issuing device."
			headerChildren={
				<Button
					variant="outline"
					nativeButton={false}
					render={<Link href="/accounting/offline-reconciliation" />}
				>
					Open offline invoice reconciliation
				</Button>
			}
		>
			<div className="space-y-5">
				<OfflineNumberReservationPanel />
				{children}
			</div>
		</PsmsModulePage>
	)
}
