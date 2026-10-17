import type { PrRecord } from "./purchase-request-types"

function formatCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)
}

type PrDocumentPreviewProps = {
	record: PrRecord
}

export function PrDocumentPreview({ record }: PrDocumentPreviewProps) {
	const totalCost = record.items.reduce(
		(sum, item) => sum + Number(item.quantity) * Number(item.unitCost),
		0
	)
	const fillerRows = Math.max(0, 8 - record.items.length)
	const today = new Date(record.createdAt).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "long",
		day: "2-digit",
	})

	return (
		<div className="document-paper rounded-md border bg-white p-6 text-xs">
			<p className="text-muted-foreground mb-1 text-right italic">Appendix 60</p>
			<h4 className="mb-4 text-center text-2xl font-semibold tracking-wide">PURCHASE REQUEST</h4>

			{/* Header metadata */}
			<table className="mb-2 w-full border-collapse">
				<tbody>
					<tr>
						<td className="border p-1.5" colSpan={2}>
							<span className="text-muted-foreground">Entity Name: </span>
							<span className="font-medium">{record.entityName || "—"}</span>
						</td>
						<td className="border p-1.5">
							<span className="text-muted-foreground">Fund Cluster: </span>
							<span className="font-medium">{record.fundCluster || "—"}</span>
						</td>
					</tr>
					<tr>
						<td className="border p-1.5">
							<span className="text-muted-foreground">Office/Section: </span>
							<span className="font-medium">{record.officeSection || "—"}</span>
						</td>
						<td className="border p-1.5">
							<span className="text-muted-foreground">PR No.: </span>
							<span className="font-medium">{record.prNo}</span>
						</td>
						<td className="border p-1.5">
							<span className="text-muted-foreground">Date: </span>
							<span className="font-medium">{today}</span>
						</td>
					</tr>
					<tr>
						<td className="border p-1.5">
							<span className="text-muted-foreground">Responsibility Center Code: </span>
							<span className="font-medium">{record.responsibilityCenterCode || "—"}</span>
						</td>
						<td className="border p-1.5">
							<span className="text-muted-foreground">Fund Source: </span>
							<span className="font-medium">{record.fundSource || "—"}</span>
						</td>
						<td className="border p-1.5">
							<span className="text-muted-foreground">Fund Type: </span>
							<span className="font-medium">{record.fundType || "—"}</span>
						</td>
					</tr>
					<tr>
						<td className="border p-1.5" colSpan={3}>
							<span className="text-muted-foreground">Project Title: </span>
							<span className="font-medium">{record.projectTitle || "—"}</span>
						</td>
					</tr>
				</tbody>
			</table>

			{/* Items table */}
			<table className="mb-2 w-full border-collapse">
				<thead>
					<tr className="bg-gray-50">
						<th className="border p-1.5 text-center">Stock / Property No.</th>
						<th className="border p-1.5 text-center">Unit</th>
						<th className="border p-1.5 text-center">Item Description</th>
						<th className="border p-1.5 text-center">Quantity</th>
						<th className="border p-1.5 text-center">Unit Cost</th>
						<th className="border p-1.5 text-center">Total Cost</th>
					</tr>
				</thead>
				<tbody>
					{record.items.map(item => (
						<tr key={item.id}>
							<td className="border p-1.5">{item.stockNo || "—"}</td>
							<td className="border p-1.5 text-center">{item.unit || "—"}</td>
							<td className="border p-1.5">{item.description}</td>
							<td className="border p-1.5 text-center">{item.quantity}</td>
							<td className="border p-1.5 text-right">{formatCurrency(Number(item.unitCost))}</td>
							<td className="border p-1.5 text-right">
								{formatCurrency(Number(item.quantity) * Number(item.unitCost))}
							</td>
						</tr>
					))}
					{Array.from({ length: fillerRows }, (_, i) => (
						<tr key={`empty-${i}`}>
							<td className="border p-1.5">&nbsp;</td>
							<td className="border p-1.5">&nbsp;</td>
							<td className="border p-1.5">&nbsp;</td>
							<td className="border p-1.5">&nbsp;</td>
							<td className="border p-1.5">&nbsp;</td>
							<td className="border p-1.5">&nbsp;</td>
						</tr>
					))}
					<tr>
						<td className="border p-1.5 text-right font-semibold" colSpan={5}>
							TOTAL
						</td>
						<td className="border p-1.5 text-right font-semibold">{formatCurrency(totalCost)}</td>
					</tr>
				</tbody>
			</table>

			{/* Purpose */}
			<div className="mb-4 border p-2">
				<span className="text-muted-foreground">Purpose: </span>
				<span>{record.purpose || "—"}</span>
			</div>

			{/* Signatories */}
			<table className="w-full border-collapse">
				<tbody>
					<tr>
						<td className="border p-3 align-top" style={{ width: "50%" }}>
							<p className="mb-1 font-semibold tracking-wide uppercase">Requested by:</p>
							<p className="mt-6 border-t border-gray-400 pt-1 text-center font-semibold">
								{record.requestedBy || "END USER"}
							</p>
							<p className="text-muted-foreground text-center">
								{record.designation || "Admin Aide II"}
							</p>
						</td>
						<td className="border p-3 align-top" style={{ width: "50%" }}>
							<p className="mb-1 font-semibold tracking-wide uppercase">Approved by:</p>
							<p className="mt-6 border-t border-gray-400 pt-1 text-center font-semibold">
								{record.approvedBy || "—"}
							</p>
							<p className="text-muted-foreground text-center">Authorized Official</p>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
