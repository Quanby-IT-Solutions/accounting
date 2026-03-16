import React from "react"

export type RlsddspPreviewProps = {
	rlsddspNo?: string
	entityName?: string
	fundCluster?: string
	// Section 1
	departmentOffice?: string
	accountableOfficer?: string
	designation?: string
	policeNotified?: string
	policeStation?: string
	policeNotifiedDate?: string
	rlsddspDate?: string
	icsNo?: string
	icsDate?: string
	// Section 2
	statusOfProperty?: string
	// Section 3
	propertyNo?: string
	description?: string
	acquisitionCost?: string
	// Section 4
	circumstances?: string
	// Section 5
	accountableOfficerSignature?: string
	accountableOfficerDate?: string
	governmentIssuedId?: string
	idNo?: string
	idDateIssued?: string
	immediateSupervisorSignature?: string
	immediateSupervisorDate?: string
	// Section 6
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

const PROPERTY_STATUSES = ["Lost", "Stolen", "Damaged", "Destroyed"] as const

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
	acquisitionCost = "0",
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
	const row = "border-b border-gray-300 text-[7pt]"
	const label = "font-semibold text-[6.5pt] text-gray-600 pr-1 whitespace-nowrap"
	const val = "text-[7pt] pb-0.5"

	return (
		<div
			style={{
				width: "210mm",
				minHeight: "297mm",
				padding: "10mm 12mm",
				fontFamily: "Arial, sans-serif",
				fontSize: "7.5pt",
				backgroundColor: "#fff",
				boxSizing: "border-box",
			}}
		>
			{/* ── Title ── */}
			<div style={{ textAlign: "center", marginBottom: "6px" }}>
				<div style={{ fontSize: "9.5pt", fontWeight: "bold", letterSpacing: "0.4px", lineHeight: 1.3 }}>
					REPORT OF LOST, STOLEN, DAMAGED OR DESTROYED
				</div>
				<div style={{ fontSize: "9.5pt", fontWeight: "bold", letterSpacing: "0.4px" }}>
					SEMI-EXPENDABLE PROPERTY (RLSDDSP)
				</div>
			</div>

			{/* ── Header: Entity / Fund / No ── */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "6px", border: "1px solid #888" }}>
				<tbody>
					<tr>
						<td style={{ width: "45%", padding: "2px 4px", borderRight: "1px solid #888" }}>
							<span style={{ fontWeight: "bold", fontSize: "6.5pt" }}>Entity Name: </span>
							<span style={{ fontSize: "7pt" }}>{entityName || "\u00a0"}</span>
						</td>
						<td style={{ width: "25%", padding: "2px 4px", borderRight: "1px solid #888" }}>
							<span style={{ fontWeight: "bold", fontSize: "6.5pt" }}>Fund Cluster: </span>
							<span style={{ fontSize: "7pt" }}>{fundCluster || "\u00a0"}</span>
						</td>
						<td style={{ width: "30%", padding: "2px 4px" }}>
							<span style={{ fontWeight: "bold", fontSize: "6.5pt" }}>RLSDDSP No.: </span>
							<span style={{ fontSize: "7pt" }}>{rlsddspNo}</span>
						</td>
					</tr>
				</tbody>
			</table>

			{/* ── Section 1 ── */}
			<div style={{ border: "1px solid #888", marginBottom: "5px" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					SECTION 1 — Identification
				</div>
				<table style={{ width: "100%", borderCollapse: "collapse" }}>
					<tbody>
						<tr className={row}>
							<td style={{ width: "25%", padding: "2px 4px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Department/Office</div>
								<div className={val}>{departmentOffice || "\u00a0"}</div>
							</td>
							<td style={{ width: "30%", padding: "2px 4px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Accountable Officer</div>
								<div className={val}>{accountableOfficer || "\u00a0"}</div>
							</td>
							<td style={{ width: "20%", padding: "2px 4px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Designation</div>
								<div className={val}>{designation || "\u00a0"}</div>
							</td>
							<td style={{ width: "25%", padding: "2px 4px" }}>
								<div className={label}>Police Notified</div>
								<div style={{ display: "flex", gap: "8px", fontSize: "7pt" }}>
									<span>
										<span style={{ border: "1px solid #888", padding: "0 3px", marginRight: "2px", backgroundColor: policeNotified === "Yes" ? "#333" : "transparent", color: policeNotified === "Yes" ? "#fff" : "inherit" }}>✓</span>
										Yes
									</span>
									<span>
										<span style={{ border: "1px solid #888", padding: "0 3px", marginRight: "2px", backgroundColor: policeNotified === "No" ? "#333" : "transparent", color: policeNotified === "No" ? "#fff" : "inherit" }}>✓</span>
										No
									</span>
								</div>
							</td>
						</tr>
						<tr>
							<td style={{ padding: "2px 4px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Police Station</div>
								<div className={val}>{policeStation || "\u00a0"}</div>
							</td>
							<td style={{ padding: "2px 4px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Date Reported to Police</div>
								<div className={val}>{fmtDate(policeNotifiedDate) || "\u00a0"}</div>
							</td>
							<td style={{ padding: "2px 4px", borderRight: "1px solid #ccc" }}>
								<div className={label}>RLSDDSP Date</div>
								<div className={val}>{fmtDate(rlsddspDate) || "\u00a0"}</div>
							</td>
							<td style={{ padding: "2px 4px" }}>
								<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px" }}>
									<div>
										<div className={label}>ICS No.</div>
										<div className={val}>{icsNo || "\u00a0"}</div>
									</div>
									<div>
										<div className={label}>ICS Date</div>
										<div className={val}>{fmtDate(icsDate) || "\u00a0"}</div>
									</div>
								</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			{/* ── Section 2 ── */}
			<div style={{ border: "1px solid #888", marginBottom: "5px" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					SECTION 2 — Status of Property
				</div>
				<div style={{ padding: "4px 8px", display: "flex", gap: "24px" }}>
					{PROPERTY_STATUSES.map(s => (
						<span key={s} style={{ fontSize: "7pt", display: "flex", alignItems: "center", gap: "4px" }}>
							<span style={{
								display: "inline-block", width: "10px", height: "10px",
								border: "1px solid #888", backgroundColor: statusOfProperty === s ? "#333" : "transparent",
								textAlign: "center", lineHeight: "10px", color: "#fff", fontSize: "8pt",
							}}>
								{statusOfProperty === s ? "✓" : ""}
							</span>
							{s}
						</span>
					))}
				</div>
			</div>

			{/* ── Section 3 ── */}
			<div style={{ border: "1px solid #888", marginBottom: "5px" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					SECTION 3 — Property Details
				</div>
				<table style={{ width: "100%", borderCollapse: "collapse" }}>
					<tbody>
						<tr>
							<td style={{ width: "30%", padding: "3px 6px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Property No.</div>
								<div className={val}>{propertyNo || "\u00a0"}</div>
							</td>
							<td style={{ width: "45%", padding: "3px 6px", borderRight: "1px solid #ccc" }}>
								<div className={label}>Description</div>
								<div className={val}>{description || "\u00a0"}</div>
							</td>
							<td style={{ width: "25%", padding: "3px 6px" }}>
								<div className={label}>Acquisition Cost</div>
								<div style={{ fontSize: "7pt", textAlign: "right" }}>{fmtCost(acquisitionCost)}</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			{/* ── Section 4 ── */}
			<div style={{ border: "1px solid #888", marginBottom: "5px" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					SECTION 4 — Circumstances
				</div>
				<div style={{ padding: "4px 6px", minHeight: "36px", fontSize: "7pt", whiteSpace: "pre-wrap" }}>
					{circumstances || "\u00a0"}
				</div>
			</div>

			{/* ── Section 5 ── */}
			<div style={{ border: "1px solid #888", marginBottom: "5px" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					SECTION 5 — Certification
				</div>
				<table style={{ width: "100%", borderCollapse: "collapse" }}>
					<tbody>
						<tr>
							<td style={{ width: "60%", padding: "4px 6px", borderRight: "1px solid #ccc", verticalAlign: "top" }}>
								<div style={{ fontWeight: "bold", fontSize: "6.5pt", marginBottom: "2px" }}>Certified by (Accountable Officer):</div>
								<table style={{ width: "100%", borderCollapse: "collapse" }}>
									<tbody>
										<tr>
											<td style={{ paddingBottom: "6px", borderBottom: "1px solid #888", width: "50%" }}>
												<div className={val}>{accountableOfficerSignature || "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0"}</div>
											</td>
											<td style={{ padding: "0 0 6px 8px", borderBottom: "1px solid #888" }}>
												<div className={val}>{fmtDate(accountableOfficerDate) || "\u00a0PH\u00a0"}</div>
											</td>
										</tr>
										<tr>
											<td style={{ paddingTop: "1px", fontSize: "6pt", color: "#555" }}>Signature Over Printed Name</td>
											<td style={{ paddingTop: "1px", paddingLeft: "8px", fontSize: "6pt", color: "#555" }}>Date</td>
										</tr>
									</tbody>
								</table>
								<div style={{ marginTop: "4px" }}>
									<table style={{ width: "100%", borderCollapse: "collapse" }}>
										<tbody>
											<tr>
												<td style={{ width: "33%", paddingRight: "4px", borderBottom: "1px solid #888", fontSize: "7pt" }}>
													{governmentIssuedId || "\u00a0"}
												</td>
												<td style={{ width: "33%", paddingRight: "4px", borderBottom: "1px solid #888", fontSize: "7pt", textAlign: "center" }}>
													{idNo || "\u00a0"}
												</td>
												<td style={{ width: "33%", borderBottom: "1px solid #888", fontSize: "7pt", textAlign: "center" }}>
													{fmtDate(idDateIssued) || "\u00a0"}
												</td>
											</tr>
											<tr>
												<td style={{ fontSize: "5.5pt", color: "#555" }}>Government Issued ID</td>
												<td style={{ fontSize: "5.5pt", color: "#555", textAlign: "center" }}>ID No.</td>
												<td style={{ fontSize: "5.5pt", color: "#555", textAlign: "center" }}>Date Issued</td>
											</tr>
										</tbody>
									</table>
								</div>
							</td>
							<td style={{ width: "40%", padding: "4px 6px", verticalAlign: "top" }}>
								<div style={{ fontWeight: "bold", fontSize: "6.5pt", marginBottom: "2px" }}>Noted by (Immediate Supervisor):</div>
								<table style={{ width: "100%", borderCollapse: "collapse" }}>
									<tbody>
										<tr>
											<td style={{ paddingBottom: "6px", borderBottom: "1px solid #888", width: "60%" }}>
												<div className={val}>{immediateSupervisorSignature || "\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0"}</div>
											</td>
											<td style={{ padding: "0 0 6px 8px", borderBottom: "1px solid #888" }}>
												<div className={val}>{fmtDate(immediateSupervisorDate) || "\u00a0"}</div>
											</td>
										</tr>
										<tr>
											<td style={{ paddingTop: "1px", fontSize: "6pt", color: "#555" }}>Signature Over Printed Name</td>
											<td style={{ paddingTop: "1px", paddingLeft: "8px", fontSize: "6pt", color: "#555" }}>Date</td>
										</tr>
									</tbody>
								</table>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			{/* ── Section 6 ── */}
			<div style={{ border: "1px solid #888" }}>
				<div style={{ backgroundColor: "#e8e8e8", padding: "2px 4px", fontWeight: "bold", fontSize: "6.5pt", borderBottom: "1px solid #888" }}>
					SECTION 6 — Notarial Details
				</div>
				<table style={{ width: "100%", borderCollapse: "collapse" }}>
					<tbody>
						<tr>
							<td style={{ padding: "3px 6px", borderRight: "1px solid #ccc", width: "20%" }}>
								<div className={label}>Sworn Date</div>
								<div className={val}>{fmtDate(swornDate) || "\u00a0"}</div>
							</td>
							<td style={{ padding: "3px 6px", borderRight: "1px solid #ccc", width: "15%" }}>
								<div className={label}>Doc No.</div>
								<div className={val}>{docNo || "\u00a0"}</div>
							</td>
							<td style={{ padding: "3px 6px", borderRight: "1px solid #ccc", width: "15%" }}>
								<div className={label}>Page No.</div>
								<div className={val}>{pageNo || "\u00a0"}</div>
							</td>
							<td style={{ padding: "3px 6px", borderRight: "1px solid #ccc", width: "15%" }}>
								<div className={label}>Book No.</div>
								<div className={val}>{bookNo || "\u00a0"}</div>
							</td>
							<td style={{ padding: "3px 6px", borderRight: "1px solid #ccc", width: "15%" }}>
								<div className={label}>Series of</div>
								<div className={val}>{seriesOf || "\u00a0"}</div>
							</td>
							<td style={{ padding: "3px 6px", width: "20%" }}>
								<div className={label}>Notary Public</div>
								<div className={val}>{notaryPublic || "\u00a0"}</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
	)
}
