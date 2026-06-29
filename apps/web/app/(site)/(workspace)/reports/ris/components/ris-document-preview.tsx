import type { RisBasicForm, RisItem } from "../types"

type RisDocumentPreviewProps = {
	basicForm: RisBasicForm
	risNo: string
	items: RisItem[]
}

export function RisDocumentPreview({ basicForm, risNo, items }: RisDocumentPreviewProps) {
	return (
		<div className="bg-background rounded-md border p-6">
			<p className="text-muted-foreground mb-1 text-right text-xs italic">Appendix 63</p>
			<h4 className="mb-4 text-center text-2xl font-semibold tracking-wide">
				REQUISITION AND ISSUE SLIP
			</h4>

			<div className="mb-2 grid grid-cols-2 gap-2 text-xs">
				<p>
					<span className="font-semibold">Entity Name:</span> {basicForm.entityName || "-"}
				</p>
				<p>
					<span className="font-semibold">Fund Cluster:</span> {basicForm.fundCluster || "-"}
				</p>
			</div>
			<table className="mb-3 min-w-full border-collapse text-xs">
				<tbody>
					<tr>
						<td className="border p-2">
							<span className="font-semibold">Division:</span> {basicForm.division || "-"}
						</td>
						<td className="border p-2">
							<span className="font-semibold">Responsibility Center Code:</span>{" "}
							{basicForm.responsibilityCenterCode || "-"}
						</td>
					</tr>
					<tr>
						<td className="border p-2">
							<span className="font-semibold">Office:</span> {basicForm.officeName || "-"}
						</td>
						<td className="border p-2">
							<span className="font-semibold">RIS No.:</span> {risNo}
						</td>
					</tr>
					<tr>
						<td className="border p-2">
							<span className="font-semibold">RIS Date:</span> {basicForm.risDate || "-"}
						</td>
						<td className="border p-2">
							<span className="font-semibold">Issue Date:</span> {basicForm.issueDate || "-"}
						</td>
					</tr>
				</tbody>
			</table>

			<table className="mb-3 min-w-full border-collapse text-xs">
				<thead>
					<tr>
						<th className="border p-1 text-center" colSpan={5}>
							Requisition
						</th>
						<th className="border p-1 text-center" colSpan={2}>
							Stock Available?
						</th>
						<th className="border p-1 text-center" colSpan={2}>
							Issue
						</th>
					</tr>
					<tr>
						<th className="border p-1">Line</th>
						<th className="border p-1">Stock No.</th>
						<th className="border p-1">Unit</th>
						<th className="border p-1">Description</th>
						<th className="border p-1">Quantity</th>
						<th className="border p-1 text-center">Yes</th>
						<th className="border p-1 text-center">No</th>
						<th className="border p-1">Quantity</th>
						<th className="border p-1">Remarks</th>
					</tr>
				</thead>
				<tbody>
					{items.map(item => (
						<tr key={`preview-${item.id}`}>
							<td className="border p-1 text-center">{item.lineNo}</td>
							<td className="border p-1">{item.stockNo}</td>
							<td className="border p-1">{item.unit}</td>
							<td className="border p-1">{item.description}</td>
							<td className="border p-1 text-right">{item.requestedQty}</td>
							<td className="border p-1 text-center">{item.stockAvailable ? "✓" : ""}</td>
							<td className="border p-1 text-center">{!item.stockAvailable ? "✓" : ""}</td>
							<td className="border p-1 text-right">{item.issuedQty}</td>
							<td className="border p-1">{item.remarks}</td>
						</tr>
					))}
					{Array.from({ length: Math.max(0, 8 - items.length) }, (_, i) => (
						<tr key={`empty-${i}`}>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
							<td className="border p-1">&nbsp;</td>
						</tr>
					))}
				</tbody>
			</table>

			<p className="mb-3 text-xs">
				<span className="font-semibold">Purpose:</span> {basicForm.purpose || "-"}
			</p>

			<table className="min-w-full border-collapse text-xs">
				<thead>
					<tr>
						<th className="border p-2" />
						<th className="border p-2 font-semibold">Requested by:</th>
						<th className="border p-2 font-semibold">Approved by:</th>
						<th className="border p-2 font-semibold">Issued by:</th>
						<th className="border p-2 font-semibold">Received by:</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td className="border p-2 font-semibold">Signature:</td>
						<td className="border p-2">&nbsp;</td>
						<td className="border p-2">&nbsp;</td>
						<td className="border p-2">&nbsp;</td>
						<td className="border p-2">&nbsp;</td>
					</tr>
					<tr>
						<td className="border p-2 font-semibold">Printed Name:</td>
						<td className="border p-2 font-semibold">{basicForm.requestedByName || "-"}</td>
						<td className="border p-2 font-semibold">{basicForm.approvedByName || "-"}</td>
						<td className="border p-2 font-semibold">{basicForm.issuedByName || "-"}</td>
						<td className="border p-2 font-semibold">{basicForm.receivedByName || "-"}</td>
					</tr>
					<tr>
						<td className="border p-2 font-semibold">Designation:</td>
						<td className="border p-2">{basicForm.requestedByDesignation || "-"}</td>
						<td className="border p-2">{basicForm.approvedByDesignation || "-"}</td>
						<td className="border p-2">{basicForm.issuedByDesignation || "-"}</td>
						<td className="border p-2">{basicForm.receivedByDesignation || "-"}</td>
					</tr>
					<tr>
						<td className="border p-2 font-semibold">Date:</td>
						<td className="border p-2">{basicForm.requestedByDate || "-"}</td>
						<td className="border p-2">{basicForm.approvedByDate || "-"}</td>
						<td className="border p-2">{basicForm.issuedByDate || "-"}</td>
						<td className="border p-2">{basicForm.receivedByDate || "-"}</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
