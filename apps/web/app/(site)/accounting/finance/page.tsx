import { redirect } from "next/navigation"

export default function LegacyFinanceTreasuryRedirectPage() {
	redirect("/accounting/treasury")
}
