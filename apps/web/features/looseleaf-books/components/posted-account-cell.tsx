import * as React from "react"

import type { LooseleafSourceDocument } from "../api/use-looseleaf-books"

type PostedAccount = LooseleafSourceDocument["postedAccounts"][number]

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })

/** Display recorded ledger lines, never infer an account from the journal type. */
export function PostedAccountCell({
	accounts = [],
	side,
}: {
	accounts?: PostedAccount[]
	side: "debit" | "credit"
}) {
	const amountKey = side === "debit" ? "debitAmount" : "creditAmount"
	const lines = accounts.filter(account => {
		const amount = Number(account[amountKey])
		return Number.isFinite(amount) && amount !== 0
	})
	if (!lines.length) return <span className="text-muted-foreground text-xs">No linked account</span>

	function renderLines(items: PostedAccount[]) {
		return (
			<ul className="space-y-2">
				{items.map((account, index) => (
					<li key={`${account.accountCode}-${index}`} className="space-y-0.5">
						<p className="text-foreground text-xs leading-relaxed [overflow-wrap:anywhere]">
							<span className="font-medium">{account.accountCode}</span> —{" "}
							{account.accountName ?? "COA account unavailable"}
						</p>
						<p className="text-muted-foreground text-xs tabular-nums">
							{currency.format(Number(account[amountKey]))}
						</p>
					</li>
				))}
			</ul>
		)
	}

	return (
		<div
			className="space-y-2"
			aria-label={`${side === "debit" ? "Debit" : "Credit"} chart-of-accounts postings`}
		>
			{renderLines(lines.slice(0, 2))}
			{lines.length > 2 ? (
				<details className="group">
					<summary className="text-primary focus-visible:outline-ring cursor-pointer rounded-sm text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2">
						Show {lines.length - 2} more
					</summary>
					<div className="pt-2">{renderLines(lines.slice(2))}</div>
				</details>
			) : null}
		</div>
	)
}
