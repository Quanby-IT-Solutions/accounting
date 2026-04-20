import { GeneralLedgerWorkbench } from "../../general-ledger/components/general-ledger-workbench"

export function ChartOfAccountsWorkbench() {
	return (
		<GeneralLedgerWorkbench
			defaultTab="chart-accounts"
			title="Chart of Accounts"
			description="Maintain the live chart of accounts used by General Ledger postings, fiscal close activities, and financial reporting."
		/>
	)
}
