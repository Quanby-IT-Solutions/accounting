"use client"

type IarPreviewItem = {
	stockNo: string
	description: string
	unit: string
	quantity: string
	unitCost: string
	totalAmount: string
	rejectedQty?: string
}

type IarPreviewProps = {
	entityName: string
	fundCluster: string
	supplier: string
	iarNo: string
	poNo: string
	deliveryDate: string
	invoiceNo: string
	requestingOffice: string
	responsibilityCenterCode: string
	items: IarPreviewItem[]
	dateInspected: string
	dateReceived: string
	isComplete?: boolean
	inspectionOfficer: string
	supplyCustodian: string
}

export function IarPreview({
	entityName,
	fundCluster,
	supplier,
	iarNo,
	poNo,
	deliveryDate,
	invoiceNo,
	requestingOffice,
	responsibilityCenterCode,
	items,
	dateInspected,
	dateReceived,
	isComplete = true,
	inspectionOfficer,
	supplyCustodian,
}: IarPreviewProps) {
	const blankRow = {
		stockNo: "",
		description: "",
		unit: "",
		quantity: "",
		unitCost: "",
		totalAmount: "",
	}
	const dataRows = items.length > 0 ? items : [blankRow]
	const previewRows = [
		...dataRows,
		...Array.from({ length: Math.max(0, 12 - dataRows.length) }, () => blankRow),
	]

	const totalAmount = items
		.reduce((sum, item) => sum + (Number(item.totalAmount || "0") || 0), 0)
		.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

	const totalRejectedQty = items
		.reduce((sum, item) => sum + (Number(item.rejectedQty || "0") || 0), 0)
		.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

	return (
		<div className="document-paper mx-auto w-full max-w-[920px] border border-gray-500 bg-white p-4 text-[11px] text-black">
			<div className="mb-1 flex justify-between italic">
				<span> </span>
				<span>Appendix 62</span>
			</div>

			<h3 className="mb-2 border-y border-gray-500 py-1 text-center text-lg font-bold">
				INSPECTION AND ACCEPTANCE REPORT
			</h3>

			<div className="mb-3 grid grid-cols-2 border border-gray-500">
				<div className="border-r border-gray-500 p-1">
					<span className="font-semibold">Entity Name :</span> {entityName || "-"}
				</div>
				<div className="p-1">
					<span className="font-semibold">Fund Cluster :</span> {fundCluster || "-"}
				</div>
			</div>

			<div className="mb-2 grid grid-cols-2 border border-gray-500">
				<div className="space-y-1 border-r border-gray-500 p-1">
					<p>
						<span className="font-semibold">Supplier :</span> {supplier || "-"}
					</p>
					<p>
						<span className="font-semibold">PO No./Date :</span> {poNo || "-"}{" "}
						{deliveryDate ? `/ ${deliveryDate}` : ""}
					</p>
					<p>
						<span className="font-semibold">Requisitioning Office/Dept. :</span>{" "}
						{requestingOffice || "-"}
					</p>
					<p>
						<span className="font-semibold">Responsibility Center Code :</span>{" "}
						{responsibilityCenterCode || "-"}
					</p>
				</div>
				<div className="space-y-1 p-1">
					<p>
						<span className="font-semibold">IAR No. :</span> {iarNo || "-"}
					</p>
					<p>
						<span className="font-semibold">Date :</span> {deliveryDate || "-"}
					</p>
					<p>
						<span className="font-semibold">Invoice No. :</span> {invoiceNo || "-"}
					</p>
				</div>
			</div>

			<table className="mb-2 w-full border-collapse border border-gray-500 text-[10px]">
				<thead>
					<tr className="bg-gray-100">
						<th className="border border-gray-500 px-1 py-1 text-left">Stock/Property</th>
						<th className="border border-gray-500 px-1 py-1 text-left">Description</th>
						<th className="border border-gray-500 px-1 py-1 text-left">Unit</th>
						<th className="border border-gray-500 px-1 py-1 text-left">Quantity</th>
						<th className="border border-gray-500 px-1 py-1 text-left">Cost</th>
						<th className="border border-gray-500 px-1 py-1 text-left">Total Amount</th>
					</tr>
				</thead>
				<tbody>
					{previewRows.map((row, index) => (
						<tr key={`iar-preview-${index}`}>
							<td className="h-6 border border-gray-400 px-1">{row.stockNo}</td>
							<td className="h-6 border border-gray-400 px-1">{row.description}</td>
							<td className="h-6 border border-gray-400 px-1">{row.unit}</td>
							<td className="h-6 border border-gray-400 px-1">{row.quantity}</td>
							<td className="h-6 border border-gray-400 px-1">{row.unitCost}</td>
							<td className="h-6 border border-gray-400 px-1">{row.totalAmount}</td>
						</tr>
					))}
					<tr>
						<td colSpan={5} className="border border-gray-500 px-1 py-1 text-right font-semibold">
							TOTAL AMOUNT
						</td>
						<td className="border border-gray-500 px-1 py-1 font-semibold">{totalAmount}</td>
					</tr>
				</tbody>
			</table>

			<div className="grid grid-cols-2 border border-gray-500">
				<div className="border-r border-gray-500 p-2">
					<p className="mb-2 font-semibold">Date Inspected: {dateInspected || "-"}</p>
					<p className="mb-3">
						Inspected, verified and found in order as to quantity and specifications
					</p>
					<p className="mt-6 border-t border-gray-500 pt-1 text-center">
						{inspectionOfficer || "Inspection Officer/Inspection Committee"}
					</p>
				</div>
				<div className="p-2">
					<p className="mb-2 font-semibold">Date Received: {dateReceived || "-"}</p>
					<p className="mb-1">[{isComplete ? "✓" : " "}] Complete</p>
					<p className="mb-3">
						[{!isComplete ? "✓" : " "}] Partial{" "}
						{!isComplete && totalRejectedQty && Number(totalRejectedQty) > 0 && (
							<span>({totalRejectedQty} qty)</span>
						)}
					</p>
					<p className="mt-6 border-t border-gray-500 pt-1 text-center">
						{supplyCustodian || "Supply and/or Property Custodian"}
					</p>
				</div>
			</div>
		</div>
	)
}
