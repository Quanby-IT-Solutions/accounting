import { GeneralLedgerWorkbench } from "../../general-ledger/components/general-ledger-workbench"

export function GeneralJournalWorkbench() {
	return (
		<GeneralLedgerWorkbench
			defaultTab="journal-entries"
			title="General Journal"
			description="Create, review, and post balanced journal entries that feed the General Ledger and enforce period-close controls."
		/>
	)
}
