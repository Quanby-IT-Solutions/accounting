"use client"

import type { CSSProperties } from "react"

const FIXED_ROWS = 18

interface EntryRow {
	dateAcquired: string
	particularsArticles: string
	propertyNo: string
	qty: string
	unitCost: string
	totalCost: string
	accumulatedDepreciation: string
	carryingAmount: string
	remarks: string
	sale: string
	transfer: string
	destruction: string
	othersSpecify: string
	total: string
	appraisedValue: string
	recordOfSalesOrNo: string
	recordOfSalesAmount: string
}

interface IirupPreviewProps {
	entityName: string
	nameOfAccountableOfficer: string
	designation: string
	station: string
	fundCluster: string
	asAt: string
	iiruspNo: string
	requestedBy?: string
	approvedBy?: string
	accountableOfficerDesignation?: string
	authorizedOfficialDesignation?: string
	inspectionOfficerSignatory?: string
	witnessSignatory?: string
	witnessDispositionDay?: string
	witnessDispositionMonth?: string
	entries: EntryRow[]
}

function fmtDate(value: string) {
	if (!value || value.trim() === "") return ""
	try {
		return new Date(value).toLocaleDateString("en-PH")
	} catch {
		return value
	}
}

function fmtQty(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return n === 0 ? "" : Number.isInteger(n) ? n.toString() : n.toFixed(2)
}

function fmtAmount(value: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	if (Number.isNaN(n)) return value
	return n === 0
		? ""
		: n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const BORDER = "1px solid #9ca3af"
const HEADER_BG = "#f3f4f6"

const thBase: CSSProperties = {
	border: BORDER,
	padding: "2px 3px",
	textAlign: "center",
	fontWeight: 600,
	backgroundColor: HEADER_BG,
	verticalAlign: "middle",
	lineHeight: "1.2",
	fontSize: "6pt",
}

const tdBase: CSSProperties = {
	border: BORDER,
	padding: "1px 3px",
	fontSize: "6.5pt",
	height: "6.5mm",
	overflowWrap: "anywhere",
	whiteSpace: "normal",
}

const sectionTh: CSSProperties = {
	...thBase,
	backgroundColor: HEADER_BG,
	fontSize: "6.5pt",
	fontWeight: 700,
}

const inventoryFieldTh: CSSProperties = {
	...thBase,
	backgroundColor: HEADER_BG,
}

const disposalFieldTh: CSSProperties = {
	...thBase,
	backgroundColor: HEADER_BG,
}

const recordSalesFieldTh: CSSProperties = {
	...thBase,
	backgroundColor: HEADER_BG,
}

const columnLabels = [
	"Date Acquired",
	"Particulars / Articles",
	"Property No.",
	"Qty",
	"Unit Cost",
	"Total Cost",
	"Accumulated Depreciation",
	"Carrying Amount",
	"Remarks",
	"Sale",
	"Transfer",
	"Destruction",
	"Others (Specify)",
	"Total",
	"Appraised Value",
	"OR No.",
	"Amount",
]

export function IirupPreview({
	entityName,
	nameOfAccountableOfficer,
	designation,
	station,
	fundCluster,
	asAt,
	iiruspNo,
	requestedBy = "",
	approvedBy = "",
	accountableOfficerDesignation = "",
	authorizedOfficialDesignation = "",
	inspectionOfficerSignatory = "",
	witnessSignatory = "",
	witnessDispositionDay = "",
	witnessDispositionMonth = "",
	entries,
}: IirupPreviewProps) {
	const rows: (EntryRow | null)[] = Array.from({ length: FIXED_ROWS }, (_, i) => entries[i] ?? null)

	return (
		<>
			<style>{`
				@media print {
					.no-print { display: none !important; }
					body { background: white !important; }
					.iirup-a4-page { box-shadow: none !important; margin: 0 !important; padding: 8mm 10mm !important; }
				}
				.iirup-a4-page * { box-sizing: border-box; }
			`}</style>

			<div style={{ overflowX: "auto", width: "100%" }}>
				<div
					className="iirup-a4-page bg-background border border-gray-300 shadow-sm"
					style={{
						width: "297mm",
						minHeight: "210mm",
						padding: "8mm 10mm",
						fontFamily: "Arial, sans-serif",
						fontSize: "7.5pt",
						color: "#000",
						display: "flex",
						flexDirection: "column",
					}}
				>
					<div
						style={{ textAlign: "right", fontSize: "6.5pt", color: "#000", marginBottom: "2mm" }}
					>
						{iiruspNo}
					</div>

					<div
						style={{
							textAlign: "center",
							fontWeight: "bold",
							fontSize: "9.5pt",
							marginBottom: "1mm",
						}}
					>
						INVENTORY AND INSPECTION REPORT OF UNSERVICEABLE PROPERTY
					</div>

					<div style={{ textAlign: "center", fontSize: "7pt", marginBottom: "3mm" }}>
						As at{" "}
						<span
							style={{ borderBottom: "1px solid #333", display: "inline-block", minWidth: "36mm" }}
						>
							{fmtDate(asAt)}
						</span>
					</div>

					<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "3mm" }}>
						<tbody>
							<tr>
								<td style={{ width: "70%", paddingBottom: "2mm" }}>
									<span style={{ fontWeight: 600 }}>Entity Name:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "150px",
											paddingBottom: "1px",
										}}
									>
										{entityName}
									</span>
								</td>
								<td style={{ width: "30%", paddingBottom: "2mm", textAlign: "right" }}>
									<span style={{ fontWeight: 600 }}>Fund Cluster:&nbsp;</span>
									<span
										style={{
											borderBottom: "1px solid #333",
											display: "inline-block",
											minWidth: "80px",
											paddingBottom: "1px",
											textAlign: "left",
										}}
									>
										{fundCluster}
									</span>
								</td>
							</tr>
						</tbody>
					</table>

					<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "3mm" }}>
						<tbody>
							<tr>
								<td style={{ width: "36%", paddingRight: "4mm", textAlign: "center" }}>
									<div
										style={{
											borderBottom: "1px solid #333",
											minHeight: "5mm",
											display: "flex",
											alignItems: "end",
											justifyContent: "center",
										}}
									>
										{nameOfAccountableOfficer}
									</div>
									<div style={{ fontSize: "6.5pt", marginTop: "1mm" }}>
										(Name of Accountable Officer)
									</div>
								</td>
								<td style={{ width: "32%", paddingRight: "4mm", textAlign: "center" }}>
									<div
										style={{
											borderBottom: "1px solid #333",
											minHeight: "5mm",
											display: "flex",
											alignItems: "end",
											justifyContent: "center",
										}}
									>
										{designation}
									</div>
									<div style={{ fontSize: "6.5pt", marginTop: "1mm" }}>(Designation)</div>
								</td>
								<td style={{ width: "32%", textAlign: "center" }}>
									<div
										style={{
											borderBottom: "1px solid #333",
											minHeight: "5mm",
											display: "flex",
											alignItems: "end",
											justifyContent: "center",
										}}
									>
										{station}
									</div>
									<div style={{ fontSize: "6.5pt", marginTop: "1mm" }}>(Station)</div>
								</td>
							</tr>
						</tbody>
					</table>

					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							fontSize: "6.5pt",
							tableLayout: "fixed",
							flex: 1,
						}}
					>
						<colgroup>
							<col style={{ width: "6%" }} />
							<col style={{ width: "12%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "4%" }} />
							<col style={{ width: "6%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "8%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "5%" }} />
							<col style={{ width: "5%" }} />
							<col style={{ width: "6%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "6%" }} />
							<col style={{ width: "7%" }} />
							<col style={{ width: "4%" }} />
							<col style={{ width: "4%" }} />
						</colgroup>

						<thead>
							<tr>
								<th colSpan={9} style={sectionTh}>
									INVENTORY
								</th>
								<th colSpan={8} style={sectionTh}>
									INSPECTION and DISPOSAL
								</th>
							</tr>
							<tr>
								{columnLabels.slice(0, 9).map(label => (
									<th key={label} rowSpan={2} style={inventoryFieldTh}>
										{label}
									</th>
								))}
								<th colSpan={5} style={sectionTh}>
									DISPOSAL
								</th>
								<th rowSpan={2} style={disposalFieldTh}>
									Appraised Value
								</th>
								<th colSpan={2} style={sectionTh}>
									RECORD OF SALES
								</th>
							</tr>
							<tr>
								{["Sale", "Transfer", "Destruction", "Others (Specify)", "Total"].map(label => (
									<th key={label} style={disposalFieldTh}>
										{label}
									</th>
								))}
								{["OR No.", "Amount"].map(label => (
									<th key={label} style={recordSalesFieldTh}>
										{label}
									</th>
								))}
							</tr>
							<tr>
								{columnLabels.map((_, index) => (
									<th key={index + 1} style={thBase}>
										({index + 1})
									</th>
								))}
							</tr>
						</thead>

						<tbody>
							{rows.map((row, index) => (
								<tr key={index}>
									<td style={{ ...tdBase, textAlign: "center" }}>
										{row ? fmtDate(row.dateAcquired) : ""}
									</td>
									<td style={tdBase}>{row?.particularsArticles ?? ""}</td>
									<td style={tdBase}>{row?.propertyNo ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "right" }}>{row ? fmtQty(row.qty) : ""}</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.unitCost) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.totalCost) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.accumulatedDepreciation) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.carryingAmount) : ""}
									</td>
									<td style={tdBase}>{row?.remarks ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>{row?.sale ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>{row?.transfer ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "center" }}>{row?.destruction ?? ""}</td>
									<td style={tdBase}>{row?.othersSpecify ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.total) : ""}
									</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.appraisedValue) : ""}
									</td>
									<td style={tdBase}>{row?.recordOfSalesOrNo ?? ""}</td>
									<td style={{ ...tdBase, textAlign: "right" }}>
										{row ? fmtAmount(row.recordOfSalesAmount) : ""}
									</td>
								</tr>
							))}
						</tbody>
					</table>

					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							tableLayout: "fixed",
							marginTop: "4mm",
							fontSize: "6.5pt",
						}}
					>
						<colgroup>
							<col style={{ width: "50%" }} />
							<col style={{ width: "25%" }} />
							<col style={{ width: "25%" }} />
						</colgroup>
						<tbody>
							<tr>
								<td style={{ border: BORDER, verticalAlign: "top", padding: "3mm" }}>
									<div style={{ marginBottom: "3mm", lineHeight: 1.35 }}>
										<i>
											I HEREBY request inspection and disposition, pursuant to Section 73 of PD
											1445, of the property enumerated above.
										</i>
									</div>
									<table
										style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}
									>
										<tbody>
											<tr>
												<td style={{ width: "50%", verticalAlign: "top", paddingRight: "2mm" }}>
													<div style={{ marginBottom: "4mm" }}>Requested by:</div>
													<div
														style={{
															borderBottom: "1px solid #333",
															minHeight: "6mm",
															display: "flex",
															alignItems: "end",
															justifyContent: "center",
															textAlign: "center",
															padding: "0 2mm 1px",
														}}
													>
														{requestedBy}
													</div>
													<div style={{ textAlign: "center", marginTop: "1mm", fontSize: "6pt" }}>
														(Signature over Printed Name of Accountable Officer)
													</div>
													<div
														style={{
															borderBottom: "1px solid #333",
															minHeight: "5mm",
															display: "flex",
															alignItems: "end",
															justifyContent: "center",
															textAlign: "center",
															padding: "0 2mm 1px",
															marginTop: "2mm",
														}}
													>
														{accountableOfficerDesignation}
													</div>
													<div style={{ textAlign: "center", marginTop: "1mm", fontSize: "6pt" }}>
														Designation of Accountable Officer
													</div>
												</td>
												<td style={{ width: "50%", verticalAlign: "top", paddingLeft: "2mm" }}>
													<div style={{ marginBottom: "4mm" }}>Approved by:</div>
													<div
														style={{
															borderBottom: "1px solid #333",
															minHeight: "6mm",
															display: "flex",
															alignItems: "end",
															justifyContent: "center",
															textAlign: "center",
															padding: "0 2mm 1px",
														}}
													>
														{approvedBy}
													</div>
													<div style={{ textAlign: "center", marginTop: "1mm", fontSize: "6pt" }}>
														(Signature over Printed Name of Authorized Official)
													</div>
													<div
														style={{
															borderBottom: "1px solid #333",
															minHeight: "5mm",
															display: "flex",
															alignItems: "end",
															justifyContent: "center",
															textAlign: "center",
															padding: "0 2mm 1px",
															marginTop: "2mm",
														}}
													>
														{authorizedOfficialDesignation}
													</div>
													<div style={{ textAlign: "center", marginTop: "1mm", fontSize: "6pt" }}>
														Designation of Authorized Official
													</div>
												</td>
											</tr>
										</tbody>
									</table>
								</td>
								<td style={{ border: BORDER, verticalAlign: "top", padding: "3mm" }}>
									<div style={{ marginBottom: "8mm", lineHeight: 1.35 }}>
										<i>
											I CERTIFY that I have inspected each and every article enumerated in this
											report, and that the disposition made thereof was, in my judgment, the best
											for the public interest.
										</i>
									</div>
									<div
										style={{
											borderBottom: "1px solid #333",
											minHeight: "6mm",
											display: "flex",
											alignItems: "end",
											justifyContent: "center",
											textAlign: "center",
											padding: "0 2mm 1px",
										}}
									>
										{inspectionOfficerSignatory}
									</div>
									<div style={{ textAlign: "center", marginTop: "1mm", fontSize: "6pt" }}>
										(Signature over Printed Name of Inspection Officer)
									</div>
								</td>
								<td style={{ border: BORDER, verticalAlign: "top", padding: "3mm" }}>
									<div style={{ marginBottom: "8mm", lineHeight: 1.35 }}>
										<i>
											I CERTIFY that I have witnessed the disposition of the articles enumerated on
											this report this {witnessDispositionDay || "____"} day of{" "}
											{witnessDispositionMonth || "___________"}.
										</i>
									</div>
									<div
										style={{
											borderBottom: "1px solid #333",
											minHeight: "6mm",
											display: "flex",
											alignItems: "end",
											justifyContent: "center",
											textAlign: "center",
											padding: "0 2mm 1px",
										}}
									>
										{witnessSignatory}
									</div>
									<div style={{ textAlign: "center", marginTop: "1mm", fontSize: "6pt" }}>
										(Signature over Printed Name of Witness)
									</div>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</>
	)
}
