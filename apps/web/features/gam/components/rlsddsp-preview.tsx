import React from "react"

export type RlsddspPreviewProps = {
	rlsddspNo?: string
	entityName?: string
	fundCluster?: string
	departmentOffice?: string
	accountableOfficer?: string
	designation?: string
	policeNotified?: string
	policeStation?: string
	policeNotifiedDate?: string
	rlsddspDate?: string
	icsNo?: string
	icsDate?: string
	statusOfProperty?: string
	propertyNo?: string
	description?: string
	acquisitionCost?: string
	circumstances?: string
	accountableOfficerSignature?: string
	accountableOfficerDate?: string
	governmentIssuedId?: string
	idNo?: string
	idDateIssued?: string
	immediateSupervisorSignature?: string
	immediateSupervisorDate?: string
	swornDate?: string
	docNo?: string
	pageNo?: string
	bookNo?: string
	seriesOf?: string
	notaryPublic?: string
}

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtCost(value?: string) {
	const n = Number(value ?? "0")
	return Number.isNaN(n) ? (value ?? "") : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function Checkbox({ checked }: { checked: boolean }) {
	return (
		<span style={{
			display: "inline-block",
			width: "10px",
			height: "10px",
			border: "1px solid #000",
			verticalAlign: "middle",
			marginRight: "3px",
			textAlign: "center",
			lineHeight: "10px",
			fontSize: "8pt",
			backgroundColor: "transparent",
		}}>
			{checked ? "✓" : ""}
		</span>
	)
}

const PROPERTY_ROWS = 5
const b = "1px solid #000"

export function RlsddspPreview({
	rlsddspNo = "Auto-generated",
	entityName = "",
	fundCluster = "",
	departmentOffice = "",
	accountableOfficer = "",
	designation = "",
	policeNotified = "",
	policeStation = "",
	policeNotifiedDate = "",
	rlsddspDate = "",
	icsNo = "",
	icsDate = "",
	statusOfProperty = "",
	propertyNo = "",
	description = "",
	acquisitionCost = "",
	circumstances = "",
	accountableOfficerSignature = "",
	accountableOfficerDate = "",
	governmentIssuedId = "",
	idNo = "",
	idDateIssued = "",
	immediateSupervisorSignature = "",
	immediateSupervisorDate = "",
	swornDate = "",
	docNo = "",
	pageNo = "",
	bookNo = "",
	seriesOf = "",
	notaryPublic = "",
}: RlsddspPreviewProps) {
	const fs = "8pt"
	const td: React.CSSProperties = { padding: "2px 5px", fontSize: fs, verticalAlign: "top" }

	// Parse sworn date for display
	let swornDay = ""
	let swornMonthYear = ""
	if (swornDate) {
		const d = new Date(swornDate)
		if (!isNaN(d.getTime())) {
			swornDay = String(d.getDate())
			swornMonthYear = d.toLocaleDateString("en-PH", { month: "long", year: "numeric" })
		}
	}

	return (
		<div style={{
			width: "210mm",
			minHeight: "297mm",
			padding: "14mm 16mm",
			fontFamily: "Arial, sans-serif",
			fontSize: fs,
			backgroundColor: "#fff",
			boxSizing: "border-box",
			position: "relative",
		}}>
			{/* ── Appendix A.9 ── */}
			<div style={{ position: "absolute", top: "8mm", right: "16mm", fontStyle: "italic", fontSize: "8.5pt" }}>
				Appendix A.9
			</div>

			{/* ── Title ── */}
			<div style={{ textAlign: "center", fontWeight: "bold", fontSize: "11pt", lineHeight: 1.35, marginBottom: "10px", marginTop: "6px" }}>
				REPORT OF LOST, STOLEN, DAMAGED OR DESTROYED SEMI-<br />EXPENDABLE PROPERTY
			</div>

			{/* ── Entity Name / Fund Cluster ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "3px" }}>
				<tbody>
					<tr>
						<td style={{ width: "55%", ...td, paddingLeft: 0 }}>
							<span style={{ fontWeight: "bold" }}>Entity Name : </span>
							<span style={{ borderBottom: b, display: "inline-block", minWidth: "120px", paddingBottom: "1px" }}>
								{entityName}
							</span>
						</td>
						<td style={{ width: "45%", ...td }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster : </span>
							<span style={{ borderBottom: b, display: "inline-block", minWidth: "80px", paddingBottom: "1px" }}>
								{fundCluster}
							</span>
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Identification section ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", border: b }}>
				<tbody>
					{/* Row 1 */}
					<tr>
						<td style={{ width: "58%", borderRight: b, borderBottom: b, ...td }}>
							<span style={{ fontWeight: "bold" }}>Department/Office : </span>{departmentOffice || "\u00a0"}
						</td>
						<td style={{ width: "42%", borderBottom: b, ...td }}>
							<span style={{ fontWeight: "bold" }}>RLSDDSP No. : </span>{rlsddspNo}
						</td>
					</tr>
					{/* Row 2 */}
					<tr>
						<td style={{ borderRight: b, borderBottom: b, ...td }}>
							<span style={{ fontWeight: "bold" }}>Accountable Officer : </span>{accountableOfficer || "\u00a0"}
						</td>
						<td style={{ borderBottom: b, ...td }}>
							<span style={{ fontWeight: "bold" }}>RLSDDSP Date : </span>{fmtDate(rlsddspDate) || "\u00a0"}
						</td>
					</tr>
					{/* Row 3 */}
					<tr>
						<td style={{ borderRight: b, borderBottom: b, ...td }}>
							<span style={{ fontWeight: "bold" }}>Designation : </span>{designation || "\u00a0"}
						</td>
						<td style={{ borderBottom: b, ...td }}>
							<span style={{ fontWeight: "bold" }}>ICS No. : </span>{icsNo || "\u00a0"}
						</td>
					</tr>
					{/* Row 4: Police Notified | ICS Date */}
					<tr>
						<td style={{ borderRight: b, ...td, paddingTop: "3px", paddingBottom: "3px" }}>
							<div style={{ display: "flex", alignItems: "flex-start", flexWrap: "wrap", gap: "0", lineHeight: 1.6 }}>
								<span style={{ fontWeight: "bold", marginRight: "4px" }}>Police Notified :</span>
								<span style={{ marginRight: "12px" }}>
									Yes&nbsp;<Checkbox checked={policeNotified === "Yes"} />
								</span>
								<span>
									<span style={{ fontWeight: "bold" }}>Police Station : </span>
									<span style={{ borderBottom: b, display: "inline-block", minWidth: "80px" }}>{policeStation}</span>
								</span>
							</div>
							<div style={{ paddingLeft: "106px", lineHeight: 1.6 }}>
								<span style={{ fontWeight: "bold" }}>Date : </span>
								<span style={{ borderBottom: b, display: "inline-block", minWidth: "70px" }}>{fmtDate(policeNotifiedDate)}</span>
							</div>
							<div style={{ lineHeight: 1.6 }}>
								<span style={{ marginLeft: "68px" }}>
									No&nbsp;<Checkbox checked={policeNotified === "No"} />
								</span>
							</div>
						</td>
						<td style={{ ...td }}>
							<span style={{ fontWeight: "bold" }}>ICS Date : </span>{fmtDate(icsDate) || "\u00a0"}
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Status of Property ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", border: b, borderTop: "none" }}>
				<tbody>
					<tr>
						<td style={{ ...td, paddingTop: "4px", paddingBottom: "6px" }}>
							<div style={{ marginBottom: "5px" }}>
								<span style={{ fontWeight: "bold" }}>Status of Property : </span>
								<span>(check applicable box)</span>
							</div>
							<table style={{ marginLeft: "20px", borderCollapse: "collapse" }}>
								<tbody>
									<tr>
										<td style={{ paddingRight: "40px", paddingBottom: "3px", fontSize: fs }}>
											<Checkbox checked={statusOfProperty === "Lost"} /> Lost
										</td>
										<td style={{ fontSize: fs, paddingBottom: "3px" }}>
											<Checkbox checked={statusOfProperty === "Damaged"} /> Damaged
										</td>
									</tr>
									<tr>
										<td style={{ fontSize: fs }}>
											<Checkbox checked={statusOfProperty === "Stolen"} /> Stolen
										</td>
										<td style={{ fontSize: fs }}>
											<Checkbox checked={statusOfProperty === "Destroyed"} /> Destroyed
										</td>
									</tr>
								</tbody>
							</table>
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Property Table ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", border: b, borderTop: "none" }}>
				<thead>
					<tr>
						<th style={{ border: b, ...td, fontWeight: "bold", textAlign: "center", width: "25%", padding: "4px 5px" }}>Property No.</th>
						<th style={{ border: b, ...td, fontWeight: "bold", textAlign: "center", width: "50%", padding: "4px 5px" }}>Description</th>
						<th style={{ border: b, ...td, fontWeight: "bold", textAlign: "center", width: "25%", padding: "4px 5px" }}>Acquisition Cost</th>
					</tr>
				</thead>
				<tbody>
					{Array.from({ length: PROPERTY_ROWS }, (_, i) => (
						<tr key={i} style={{ height: "20px" }}>
							<td style={{ border: b, ...td }}>{i === 0 ? (propertyNo || "\u00a0") : "\u00a0"}</td>
							<td style={{ border: b, ...td }}>{i === 0 ? (description || "\u00a0") : "\u00a0"}</td>
							<td style={{ border: b, ...td, textAlign: "right" }}>{i === 0 && acquisitionCost ? fmtCost(acquisitionCost) : "\u00a0"}</td>
						</tr>
					))}
				</tbody>
			</table>

			{/* ── Circumstances ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", border: b, borderTop: "none" }}>
				<tbody>
					<tr>
						<td style={{ ...td, paddingTop: "4px", verticalAlign: "top" }}>
							<div style={{ fontWeight: "bold", marginBottom: "4px" }}>Circumstances:</div>
							<div style={{ minHeight: "55px", fontSize: fs, whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
								{circumstances || "\u00a0"}
							</div>
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Certification ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", border: b, borderTop: "none" }}>
				<tbody>
					<tr>
						{/* Left: Certify + AO */}
						<td style={{ width: "55%", borderRight: b, ...td, paddingTop: "6px", paddingBottom: "6px", verticalAlign: "top" }}>
							<div style={{ fontSize: "7.5pt", marginBottom: "16px", lineHeight: 1.4 }}>
								I hereby certify that the item/s and circumstances stated above are true and correct.
							</div>
							{/* AO signature line */}
							<div style={{ borderBottom: b, minHeight: "20px", marginBottom: "2px" }}>
								<span style={{ fontSize: fs }}>{accountableOfficerSignature || ""}</span>
							</div>
							<div style={{ fontSize: "7pt", textAlign: "center", marginBottom: "12px" }}>
								Signature over Printed Name of the Accountable Officer
							</div>
							{/* AO Date */}
							<div>
								<span style={{ borderBottom: b, display: "inline-block", minWidth: "90px", minHeight: "16px", fontSize: fs }}>
									{fmtDate(accountableOfficerDate)}
								</span>
							</div>
							<div style={{ fontSize: "7pt", marginBottom: "12px" }}>Date</div>
							{/* Gov ID fields */}
							<div style={{ fontSize: fs, lineHeight: 1.9 }}>
								<div>
									<span style={{ fontWeight: "bold" }}>Government Issued ID : </span>
									<span style={{ borderBottom: b, display: "inline-block", minWidth: "100px" }}>{governmentIssuedId}</span>
								</div>
								<div>
									<span style={{ fontWeight: "bold" }}>ID No. : </span>
									<span style={{ borderBottom: b, display: "inline-block", minWidth: "130px" }}>{idNo}</span>
								</div>
								<div>
									<span style={{ fontWeight: "bold" }}>Date Issued : </span>
									<span style={{ borderBottom: b, display: "inline-block", minWidth: "100px" }}>{fmtDate(idDateIssued)}</span>
								</div>
							</div>
						</td>
						{/* Right: Noted by + Supervisor */}
						<td style={{ width: "45%", ...td, paddingTop: "6px", paddingBottom: "6px", verticalAlign: "top" }}>
							<div style={{ fontSize: fs, marginBottom: "20px" }}>Noted by:</div>
							{/* Supervisor signature line */}
							<div style={{ borderBottom: b, minHeight: "20px", marginTop: "16px", marginBottom: "2px" }}>
								<span style={{ fontSize: fs }}>{immediateSupervisorSignature || ""}</span>
							</div>
							<div style={{ fontSize: "7pt", textAlign: "center", marginBottom: "12px" }}>
								Signature over Printed Name of the Immediate Supervisor
							</div>
							{/* Supervisor Date */}
							<div>
								<span style={{ borderBottom: b, display: "inline-block", minWidth: "90px", minHeight: "16px", fontSize: fs }}>
									{fmtDate(immediateSupervisorDate)}
								</span>
							</div>
							<div style={{ fontSize: "7pt" }}>Date</div>
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Subscribed and Sworn ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", border: b, borderTop: "none" }}>
				<tbody>
					<tr>
						<td style={{ ...td, paddingTop: "6px", paddingBottom: "6px" }}>
							<div style={{ fontSize: fs, marginBottom: "10px", lineHeight: 1.5 }}>
								<span style={{ fontWeight: "bold" }}>SUBSCRIBED AND SWORN </span>
								to before me this{" "}
								<span style={{ borderBottom: b, display: "inline-block", minWidth: "30px", textAlign: "center" }}>{swornDay}</span>
								{" "}day of{" "}
								<span style={{ borderBottom: b, display: "inline-block", minWidth: "100px", textAlign: "center" }}>{swornMonthYear}</span>
								, affiant exhibiting the above government issued identification card.
							</div>
							<table style={{ width: "100%", borderCollapse: "collapse" }}>
								<tbody>
									<tr>
										<td style={{ width: "50%", verticalAlign: "bottom", fontSize: fs }}>
											<div style={{ lineHeight: 2.0 }}>
												<div>Doc. No.&nbsp;&nbsp;<span style={{ borderBottom: b, display: "inline-block", minWidth: "60px" }}>{docNo}</span></div>
												<div>Page No.&nbsp;&nbsp;<span style={{ borderBottom: b, display: "inline-block", minWidth: "60px" }}>{pageNo}</span></div>
												<div>Book No.&nbsp;&nbsp;<span style={{ borderBottom: b, display: "inline-block", minWidth: "60px" }}>{bookNo}</span></div>
												<div>Series of&nbsp;&nbsp;<span style={{ borderBottom: b, display: "inline-block", minWidth: "60px" }}>{seriesOf}</span></div>
											</div>
										</td>
										<td style={{ width: "50%", verticalAlign: "bottom", textAlign: "center", fontSize: fs }}>
											<div style={{ borderBottom: b, minHeight: "20px", marginBottom: "2px", marginLeft: "20px", marginRight: "20px" }}>
												{notaryPublic}
											</div>
											<div>Notary Public</div>
										</td>
									</tr>
								</tbody>
							</table>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
