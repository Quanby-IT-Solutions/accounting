import React from "react"

const ITEM_ROWS = 8

type RlsddpPreviewProps = {
	entityName?: string
	fundCluster?: string
	departmentOffice?: string
	accountableOfficer?: string
	designation?: string
	policeNotified?: string
	policeStation?: string
	policeNotifiedDate?: string
	rlsddpNo?: string
	rlsddpDate?: string
	parNo?: string
	parDate?: string
	statusOfProperty?: string
	propertyNo?: string
	description?: string
	acquisitionCost?: string
	circumstance?: string
	accountableOfficerSignature?: string
	accountableOfficerDate?: string
	governmentIssuedId?: string
	idNo?: string
	dateIssued?: string
	immediateSupervisorSignature?: string
	immediateSupervisorDate?: string
	subscribedDay?: string
	subscribedMonth?: string
	docNo?: string
	pageNo?: string
	bookNo?: string
	seriesOf?: string
	notaryPublic?: string
}

function fmtDate(value?: string) {
	if (!value || value.trim() === "") return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtAmount(value?: string) {
	if (!value || value.trim() === "") return ""
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const checkbox = (checked: boolean) => (
	<span
		style={{
			display: "inline-block",
			width: "10px",
			height: "10px",
			border: "1px solid #000",
			marginRight: "3px",
			textAlign: "center",
			lineHeight: "10px",
			fontSize: "7pt",
			verticalAlign: "middle",
		}}
	>
		{checked ? "\u2713" : ""}
	</span>
)

export function RlsddpPreview({
	entityName = "",
	fundCluster = "",
	departmentOffice = "",
	accountableOfficer = "",
	designation = "",
	policeNotified = "",
	policeStation = "",
	policeNotifiedDate = "",
	rlsddpNo = "",
	rlsddpDate = "",
	parNo = "",
	parDate = "",
	statusOfProperty = "",
	propertyNo = "",
	description = "",
	acquisitionCost = "",
	circumstance = "",
	accountableOfficerSignature = "",
	accountableOfficerDate = "",
	governmentIssuedId = "",
	idNo = "",
	dateIssued = "",
	immediateSupervisorSignature = "",
	immediateSupervisorDate = "",
	subscribedDay = "",
	subscribedMonth = "",
	docNo = "",
	pageNo = "",
	bookNo = "",
	seriesOf = "",
	notaryPublic = "",
}: RlsddpPreviewProps) {
	const cell = "border border-gray-800 px-1 py-0.5 text-[7pt] align-top"
	const th = "border border-gray-800 px-1 py-0.5 text-[7pt] font-semibold bg-gray-50"

	const status = statusOfProperty.toLowerCase()
	const hasItem = Boolean(propertyNo || description || acquisitionCost)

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
			{/* Appendix label */}
			<div style={{ textAlign: "right", marginBottom: "4px", fontSize: "7pt", fontStyle: "italic" }}>
				Appendix 75
			</div>

			{/* Title */}
			<div style={{ textAlign: "center", marginBottom: "8px" }}>
				<div style={{ fontSize: "9pt", fontWeight: "bold", letterSpacing: "0.3px" }}>
					REPORT OF LOST, STOLEN, DAMAGED OR DESTROYED PROPERTY
				</div>
			</div>

			{/* Entity Name / Fund Cluster */}
			<table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "4px", fontSize: "7pt" }}>
				<tbody>
					<tr>
						<td style={{ width: "55%", padding: "1px 0" }}>
							<span style={{ fontWeight: "bold" }}>Entity Name : </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "130px", minHeight: "13px" }}>
								{entityName || "\u00a0"}
							</span>
						</td>
						<td style={{ width: "45%", padding: "1px 0", textAlign: "right" }}>
							<span style={{ fontWeight: "bold" }}>Fund Cluster: </span>
							<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "90px", minHeight: "13px" }}>
								{fundCluster || "\u00a0"}
							</span>
						</td>
					</tr>
				</tbody>
			</table>

			{/* Main bordered section */}
			<div style={{ border: "1px solid #000" }}>

				{/* Row 1: Dept/Office | RLSDDP No. */}
				<table style={{ width: "100%", borderCollapse: "collapse", borderBottom: "1px solid #000", fontSize: "7pt" }}>
					<tbody>
						<tr>
							<td style={{ width: "60%", padding: "2px 4px", borderRight: "1px solid #000", fontWeight: "bold" }}>
								Department/Office :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "140px", minHeight: "13px", fontWeight: "normal" }}>
									{departmentOffice || "\u00a0"}
								</span>
							</td>
							<td style={{ width: "40%", padding: "2px 4px", fontWeight: "bold" }}>
								RLSDDP No. :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "80px", minHeight: "13px", fontWeight: "normal" }}>
									{rlsddpNo || "\u00a0"}
								</span>
							</td>
						</tr>
						<tr>
							<td style={{ width: "60%", padding: "2px 4px", borderRight: "1px solid #000", fontWeight: "bold" }}>
								Accountable Officer :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "130px", minHeight: "13px", fontWeight: "normal" }}>
									{accountableOfficer || "\u00a0"}
								</span>
							</td>
							<td style={{ width: "40%", padding: "2px 4px", fontWeight: "bold" }}>
								RLSDDP Date :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "80px", minHeight: "13px", fontWeight: "normal" }}>
									{fmtDate(rlsddpDate) || "\u00a0"}
								</span>
							</td>
						</tr>
						<tr>
							<td style={{ width: "60%", padding: "2px 4px", borderRight: "1px solid #000", fontWeight: "bold" }}>
								Designation :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "150px", minHeight: "13px", fontWeight: "normal" }}>
									{designation || "\u00a0"}
								</span>
							</td>
							<td style={{ width: "40%", padding: "2px 4px", fontWeight: "bold" }}>
								PAR No. :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "80px", minHeight: "13px", fontWeight: "normal" }}>
									{parNo || "\u00a0"}
								</span>
							</td>
						</tr>
						{/* Police Notified row */}
						<tr>
							<td style={{ width: "60%", padding: "2px 4px", borderRight: "1px solid #000", verticalAlign: "top" }}>
								<div style={{ display: "flex", alignItems: "flex-start", gap: "6px", flexWrap: "wrap" }}>
									<span style={{ fontWeight: "bold" }}>Police Notified :</span>
									<span>
										{checkbox(policeNotified === "Yes")}
										<span style={{ marginRight: "10px" }}>Yes</span>
									</span>
									<span style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
										<span>
											<span style={{ fontWeight: "bold" }}>Police Station : </span>
											<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "90px", minHeight: "13px" }}>
												{policeStation || "\u00a0"}
											</span>
										</span>
										<span>
											<span style={{ fontWeight: "bold" }}>Date : </span>
											<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "90px", minHeight: "13px" }}>
												{fmtDate(policeNotifiedDate) || "\u00a0"}
											</span>
										</span>
									</span>
								</div>
								<div style={{ marginTop: "2px" }}>
									{checkbox(policeNotified === "No")}
									<span>No</span>
								</div>
							</td>
							<td style={{ width: "40%", padding: "2px 4px", fontWeight: "bold", verticalAlign: "top" }}>
								PAR Date :{" "}
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "80px", minHeight: "13px", fontWeight: "normal" }}>
									{fmtDate(parDate) || "\u00a0"}
								</span>
							</td>
						</tr>
					</tbody>
				</table>

				{/* Status of Property */}
				<div style={{ padding: "4px 6px", borderBottom: "1px solid #000", fontSize: "7pt" }}>
					<div style={{ fontWeight: "bold", marginBottom: "4px" }}>Status of Property : (check applicable box)</div>
					<div style={{ display: "flex", gap: "32px", paddingLeft: "16px" }}>
						<div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
							<span>{checkbox(status === "lost")}<span>Lost</span></span>
							<span>{checkbox(status === "stolen")}<span>Stolen</span></span>
						</div>
						<div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
							<span>{checkbox(status === "damaged")}<span>Damaged</span></span>
							<span>{checkbox(status === "destroyed")}<span>Destroyed</span></span>
						</div>
					</div>
				</div>

				{/* Property table */}
				<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt", borderBottom: "1px solid #000" }}>
					<thead>
						<tr>
							<th className={th} style={{ width: "25%", textAlign: "center" }}>Property No.</th>
							<th className={th} style={{ width: "50%", textAlign: "center" }}>Description</th>
							<th className={th} style={{ width: "25%", textAlign: "center" }}>Acquisition Cost</th>
						</tr>
					</thead>
					<tbody>
						{hasItem && (
							<tr style={{ height: "16px" }}>
								<td className={cell}>{propertyNo || "\u00a0"}</td>
								<td className={cell}>{description || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>{fmtAmount(acquisitionCost) || "\u00a0"}</td>
							</tr>
						)}
						{Array.from({ length: Math.max(0, ITEM_ROWS - (hasItem ? 1 : 0)) }).map((_, i) => (
							<tr key={i} style={{ height: "16px" }}>
								<td className={cell}>&nbsp;</td>
								<td className={cell}>&nbsp;</td>
								<td className={cell}>&nbsp;</td>
							</tr>
						))}
					</tbody>
				</table>

				{/* Circumstances */}
				<div style={{ padding: "4px 6px", borderBottom: "1px solid #000", fontSize: "7pt" }}>
					<div style={{ fontWeight: "bold", marginBottom: "4px" }}>Circumstances:</div>
					{[0, 1, 2, 3].map(i => (
						<div
							key={i}
							style={{
								borderBottom: "1px solid #000",
								minHeight: "14px",
								marginBottom: "4px",
								paddingLeft: "4px",
							}}
						>
							{i === 0 ? (circumstance || "\u00a0") : "\u00a0"}
						</div>
					))}
				</div>

				{/* Signatory section */}
				<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt" }}>
					<tbody>
						<tr>
							{/* Left: AO certification */}
							<td style={{ width: "55%", padding: "6px 8px", borderRight: "1px solid #000", verticalAlign: "top" }}>
								<div style={{ marginBottom: "12px", lineHeight: "1.4" }}>
									I hereby certify that the item/s and circumstances stated above are true and correct.
								</div>
								<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
									{accountableOfficerSignature || "\u00a0"}
								</div>
								<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "10px" }}>
									Signature over Printed Name of the Accountable Officer
								</div>
								<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px", width: "120px" }}>
									{fmtDate(accountableOfficerDate) || "\u00a0"}
								</div>
								<div style={{ fontSize: "6.5pt", marginBottom: "10px", width: "120px", textAlign: "center" }}>
									Date
								</div>
								<div style={{ marginBottom: "2px" }}>
									<span style={{ fontWeight: "bold" }}>Government Issued ID : </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "100px", minHeight: "13px" }}>
										{governmentIssuedId || "\u00a0"}
									</span>
								</div>
								<div style={{ marginBottom: "2px" }}>
									<span style={{ fontWeight: "bold" }}>ID No. : </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "130px", minHeight: "13px" }}>
										{idNo || "\u00a0"}
									</span>
								</div>
								<div>
									<span style={{ fontWeight: "bold" }}>Date Issued : </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "110px", minHeight: "13px" }}>
										{fmtDate(dateIssued) || "\u00a0"}
									</span>
								</div>
							</td>

							{/* Right: Noted by */}
							<td style={{ width: "45%", padding: "6px 8px", verticalAlign: "top" }}>
								<div style={{ marginBottom: "24px" }}>Noted by:</div>
								<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
									{immediateSupervisorSignature || "\u00a0"}
								</div>
								<div style={{ textAlign: "center", fontSize: "6.5pt", marginBottom: "10px" }}>
									Signature over Printed Name of the Immediate Supervisor
								</div>
								<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px", width: "100px" }}>
									{fmtDate(immediateSupervisorDate) || "\u00a0"}
								</div>
								<div style={{ fontSize: "6.5pt", width: "100px", textAlign: "center" }}>
									Date
								</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

			{/* SUBSCRIBED AND SWORN */}
			<div style={{ border: "1px solid #000", borderTop: "none", padding: "6px 8px", fontSize: "7pt" }}>
				<div style={{ marginBottom: "6px", lineHeight: "1.5" }}>
					<strong>SUBSCRIBED AND SWORN</strong> to before me this{" "}
					<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "40px", minHeight: "13px" }}>
						{subscribedDay || "\u00a0"}
					</span>{" "}
					day of{" "}
					<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "70px", minHeight: "13px" }}>
						{subscribedMonth || "\u00a0"}
					</span>
					, affiant exhibiting the above government issued identification card.
				</div>

				<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt" }}>
					<tbody>
						<tr>
							<td style={{ width: "50%", padding: "2px 0", verticalAlign: "top" }}>
								<div style={{ marginBottom: "2px" }}>
									Doc. No. :{" "}
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "60px", minHeight: "13px" }}>
										{docNo || "\u00a0"}
									</span>
								</div>
								<div style={{ marginBottom: "2px" }}>
									Page No. :{" "}
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "60px", minHeight: "13px" }}>
										{pageNo || "\u00a0"}
									</span>
								</div>
								<div style={{ marginBottom: "2px" }}>
									Book No. :{" "}
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "60px", minHeight: "13px" }}>
										{bookNo || "\u00a0"}
									</span>
								</div>
								<div>
									Series of{" "}
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", minWidth: "60px", minHeight: "13px" }}>
										{seriesOf || "\u00a0"}
									</span>
								</div>
							</td>
							<td style={{ width: "50%", padding: "2px 8px", verticalAlign: "bottom", textAlign: "center" }}>
								<div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginBottom: "2px" }}>
									{notaryPublic || "\u00a0"}
								</div>
								<div style={{ fontSize: "6.5pt" }}>Notary Public</div>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
	)
}
