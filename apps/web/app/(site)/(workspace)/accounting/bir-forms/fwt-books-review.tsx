import type { FwtBooksReview as BooksReview } from "@repo/contracts/bir-0619f"

export function FwtBooksReview({ reviews }: { reviews: BooksReview[] }) {
	if (!reviews.length) return null
	return (
		<details
			className="rounded-md border p-3 text-sm"
			open={reviews.some(r => r.issues.length > 0)}
		>
			<summary className="cursor-pointer font-medium">Books reconciliation — all six pages</summary>
			<p className="text-muted-foreground my-2">
				Each posted liability is counted once through the General Ledger. The other five books
				identify its source. These debit and credit totals include reversals and payments; they are
				control totals, not the tax due. Only reviewed FWT accounts are shown.
			</p>
			{reviews.map(review => (
				<div key={review.periodStart} className="my-3 space-y-2">
					<p>
						{review.periodStart} to {review.periodEnd}
					</p>
					<div className="overflow-x-auto">
						<table className="w-full text-left text-sm">
							<thead>
								<tr>
									<th>Book</th>
									<th>Posted entries</th>
									<th>FWT debits (PHP)</th>
									<th>FWT credits (PHP)</th>
								</tr>
							</thead>
							<tbody>
								{review.coverage.map(row => (
									<tr key={row.book} className="border-t">
										<td className="py-1">{row.book}</td>
										<td>{row.entries}</td>
										<td>{row.liabilityDebit}</td>
										<td>{row.liabilityCredit}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					{review.issues.length > 0 ? (
						<ul role="alert" className="text-destructive list-disc pl-5">
							{review.issues.map(issue => (
								<li key={issue}>{issue}</li>
							))}
						</ul>
					) : (
						<p className="text-muted-foreground">
							Book links reconcile. Confirm tax classifications and completeness before generating.
						</p>
					)}
				</div>
			))}
			<p className="text-muted-foreground">
				Books cannot determine the income ATC, applicable rate, residency or treaty eligibility,
				fringe-benefit gross-up, exempt-income treatment, or proof of BIR payment. Supply and review
				those records separately. Sales VAT, customer withholding credits and supplier payments do
				not automatically become FWT payable.
			</p>
		</details>
	)
}
