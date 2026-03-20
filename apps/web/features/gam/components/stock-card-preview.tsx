type StockCardPreviewProps = {
	stockCardNo: string
	itemCode: string
	itemName: string
	warehouse: string
	receiptQty: string
	issueQty: string
	balanceQty: string
	referenceDoc: string
	transactionDate: string
	status?: string
}

function formatDate(value: string) {
	if (!value) return "-"
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return value
	return date.toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

export function StockCardPreview({
	stockCardNo,
	itemCode,
	itemName,
	warehouse,
	receiptQty,
	issueQty,
	balanceQty,
	referenceDoc,
	transactionDate,
	status,
}: StockCardPreviewProps) {
	return (
		<div className="rounded-md border bg-white p-6">
			<h4 className="mb-5 text-center text-lg font-semibold tracking-wide">STOCK CARD</h4>

			<div className="grid gap-2 border p-3 text-xs md:grid-cols-2">
				<p>
					<span className="font-semibold">Stock Card No:</span> {stockCardNo || "-"}
				</p>
				<p>
					<span className="font-semibold">Item Code:</span> {itemCode || "-"}
				</p>
				<p>
					<span className="font-semibold">Item Name:</span> {itemName || "-"}
				</p>
				<p>
					<span className="font-semibold">Warehouse:</span> {warehouse || "-"}
				</p>
				<p>
					<span className="font-semibold">Reference:</span> {referenceDoc || "-"}
				</p>
				<p>
					<span className="font-semibold">Transaction Date:</span> {formatDate(transactionDate)}
				</p>
				{status ? (
					<p>
						<span className="font-semibold">Status:</span> {status}
					</p>
				) : null}
			</div>

			<table className="mt-4 min-w-full border-collapse text-xs">
				<thead>
					<tr>
						<th className="border bg-slate-50 p-2 text-left">Receipt Qty</th>
						<th className="border bg-slate-50 p-2 text-left">Issue Qty</th>
						<th className="border bg-slate-50 p-2 text-left">Balance Qty</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border p-2">{receiptQty || "-"}</td>
						<td className="border p-2">{issueQty || "-"}</td>
						<td className="border p-2">{balanceQty || "-"}</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
