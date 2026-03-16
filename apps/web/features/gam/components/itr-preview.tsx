import React from "react"

type ItrItem = {
	dateAcquired?: string
	itemNo?: string
	icsNo?: string
	icsDate?: string
	description?: string
	amount: string
	conditionOfInventory?: string
}

type ItrPreviewProps = {
	entityName?: string
	fundCluster?: string
	fromAccountableOfficer?: string
	toAccountableOfficer?: string
	itrNo?: string
	transferDate?: string
	transferType?: string
	items: ItrItem[]
}

const FIXED_ROWS = 10

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtAmount(value: string) {
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function ItrPreview({
	entityName = "",
	fundCluster = "",
	fromAccountableOfficer = "",
	toAccountableOfficer = "",
	itrNo = "Auto-generated",
	transferDate = "",
	transferType = "",
	items,
}: ItrPreviewProps) {
	const rows = Array.from({ length: FIXED_ROWS }, (_, i) => items[i] ?? null)

	const totalAmount = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)

	const cell = "border border-gray-400 px-1 py-0.5 text-[7pt] align-top"
	const th = "border border-gray-400 px-1 py-0.5 text-[7pt] font-semibold text-center"

	return (
		<div
			style={{
				width: "210mm",
				minHeight: "297mm",
				padding: "12mm 14mm",
				fontFamily: "Arial, sans-serif",
				fontSize: "7.5pt",
				backgroundColor: "#fff",
				boxSizing: "border-box",
			}}
		>
			{/* Title */}
			<div style={{ textAlign: "center", marginBottom: "6px" }}>
				<div style={{ fontSize: "10pt", fontWeight: "bold", letterSpacing: "0.5px" }}>
					INVENTORY TRANSFER REPORT (ITR)
				</div>
			</div>

			{/* Header info */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "6px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "50%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Entity Name: </span>{entityName || "\u00a0"}
						</td>
						<td style={{ width: "50%", padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster: </span>{fundCluster || "\u00a0"}
						</td>
					</tr>
					<tr>
						<td colSpan={2} style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>From Accountable Officer / Agency / Fund Cluster: </span>
							{fromAccountableOfficer || "\u00a0"}
						</td>
					</tr>
					<tr>
						<td colSpan={2} style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>To Accountable Officer / Agency / Fund Cluster: </span>
							{toAccountableOfficer || "\u00a0"}
						</td>
					</tr>
					<tr>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>ITR No.: </span>{itrNo}
						</td>
						<td style={{ padding: "1px 2px" }}>
							<span style={{ fontWeight: "bold" }}>Date: </span>{fmtDate(transferDate) || "\u00a0"}
							{"\u00a0\u00a0\u00a0"}
							<span style={{ fontWeight: "bold" }}>Transfer Type: </span>{transferType || "\u00a0"}
						</td>
					</tr>
				</tbody>
			</table>

			{/* Items table */}
			<div style={{ overflowX: "auto" }}>
				<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
					<colgroup>
						<col style={{ width: "12%" }} />
						<col style={{ width: "10%" }} />
						<col style={{ width: "15%" }} />
						<col style={{ width: "33%" }} />
						<col style={{ width: "14%" }} />
						<col style={{ width: "16%" }} />
					</colgroup>
					<thead>
						<tr>
							<th className={th}>Date Acquired</th>
							<th className={th}>Item No.</th>
							<th className={th}>ICS No. / Date</th>
							<th className={th}>Description</th>
							<th className={th}>Amount</th>
							<th className={th}>Condition of Inventory</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((item, idx) => (
							<tr key={idx} style={{ height: "18px" }}>
								<td className={cell}>{item ? fmtDate(item.dateAcquired) : "\u00a0"}</td>
								<td className={cell}>{item?.itemNo || "\u00a0"}</td>
								<td className={cell}>
									{item
										? [item.icsNo, fmtDate(item.icsDate)].filter(Boolean).join(" / ") || "\u00a0"
										: "\u00a0"}
								</td>
								<td className={cell}>{item?.description || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>
									{item ? fmtAmount(item.amount) : "\u00a0"}
								</td>
								<td className={cell}>{item?.conditionOfInventory || "\u00a0"}</td>
							</tr>
						))}
						<tr>
							<td className={cell} colSpan={4} style={{ textAlign: "right", fontWeight: "bold" }}>
								TOTAL
							</td>
							<td className={cell} style={{ textAlign: "right", fontWeight: "bold" }}>
								{fmtAmount(String(totalAmount))}
							</td>
							<td className={cell} />
						</tr>
					</tbody>
				</table>
			</div>

			{/* Signature section */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginTop: "12px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "50%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Transferred by:</div>
							<div style={{ marginTop: "20px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Signature over Printed Name / Designation / Date
							</div>
						</td>
						<td style={{ width: "50%", padding: "2px 4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold" }}>Received by:</div>
							<div style={{ marginTop: "20px", borderTop: "1px solid #000", paddingTop: "2px" }}>
								Signature over Printed Name / Designation / Date
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
