import React from "react"

type PtrLine = {
	dateAcquired?: string
	propertyNo?: string
	description?: string
	amount: string
	conditionOfPPE?: string
}

type PtrPreviewProps = {
	entityName?: string
	fundCluster?: string
	fromAccountableOfficer?: string
	toAccountableOfficer?: string
	ptrNo?: string
	date?: string
	transferType?: string
	othersSpecify?: string
	reasonForTransfer?: string
	approvedBy?: { sig?: string; name?: string; designation?: string; date?: string }
	releasedBy?: { sig?: string; name?: string; designation?: string; date?: string }
	receivedBy?: { sig?: string; name?: string; designation?: string; date?: string }
	lines: PtrLine[]
}

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtAmount(value: string) {
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function PtrPreview({
	entityName = "",
	fundCluster = "",
	fromAccountableOfficer = "",
	toAccountableOfficer = "",
	ptrNo = "Auto-generated",
	date = "",
	transferType = "",
	othersSpecify = "",
	reasonForTransfer = "",
	approvedBy = {},
	releasedBy = {},
	receivedBy = {},
	lines,
}: PtrPreviewProps) {
	const rows = lines.length > 0 ? lines : [null]

	const cell = "border border-gray-800 px-1 py-0.5 text-[7pt] align-top"
	const th = "border border-gray-800 px-1 py-0.5 text-[7pt] font-semibold text-center"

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
			{/* Header */}
			<div style={{ textAlign: "right", marginBottom: "4px", fontSize: "7pt" }}>
				Appendix 76
			</div>
			<div style={{ textAlign: "center", marginBottom: "8px" }}>
				<div style={{ fontSize: "10pt", fontWeight: "bold", letterSpacing: "0.5px" }}>
					PROPERTY TRANSFER REPORT
				</div>
			</div>

			{/* Entity Name & Fund Cluster */}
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
				</tbody>
			</table>

			{/* Main border box */}
			<div style={{ border: "1px solid #000" }}>
				{/* From/To + PTR/Date */}
				<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt" }}>
					<tbody>
						<tr>
							<td style={{ width: "70%", padding: "4px 6px", borderRight: "1px solid #000", verticalAlign: "top" }}>
								<div style={{ marginBottom: "4px" }}>
									<span style={{ fontWeight: "bold" }}>From Accountable Officer/Agency/Fund Cluster: </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", width: "calc(100% - 280px)", minHeight: "14px" }}>
										{fromAccountableOfficer || "\u00a0"}
									</span>
								</div>
								<div>
									<span style={{ fontWeight: "bold" }}>To Accountable Officer/Agency/Fund Cluster: </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", width: "calc(100% - 280px)", minHeight: "14px" }}>
										{toAccountableOfficer || "\u00a0"}
									</span>
								</div>
							</td>
							<td style={{ width: "30%", padding: "4px 6px", verticalAlign: "top" }}>
								<div style={{ marginBottom: "4px" }}>
									<span style={{ fontWeight: "bold" }}>PTR No.: </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", width: "80px", minHeight: "14px" }}>
										{ptrNo || "\u00a0"}
									</span>
								</div>
								<div>
									<span style={{ fontWeight: "bold" }}>Date: </span>
									<span style={{ borderBottom: "1px solid #000", display: "inline-block", width: "80px", minHeight: "14px" }}>
										{fmtDate(date) || "\u00a0"}
									</span>
								</div>
							</td>
						</tr>
					</tbody>
				</table>

				{/* Transfer Type */}
				<div style={{ padding: "4px 6px", borderTop: "1px solid #000", borderBottom: "1px solid #000", fontSize: "7pt" }}>
					<div style={{ fontWeight: "bold", marginBottom: "4px" }}>Transfer Type: (check only one)</div>
					<div style={{ marginLeft: "24px", display: "flex", gap: "24px" }}>
						<div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
							<label style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer" }}>
								<input type="checkbox" style={{ width: "10px", height: "10px" }} checked={transferType === "Donation"} readOnly />
								<span>Donation</span>
							</label>
							<label style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer" }}>
								<input type="checkbox" style={{ width: "10px", height: "10px" }} checked={transferType === "Reassignment"} readOnly />
								<span>Reassignment</span>
							</label>
						</div>
						<div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
							<label style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer" }}>
								<input type="checkbox" style={{ width: "10px", height: "10px" }} checked={transferType === "Relocate"} readOnly />
								<span>Relocate</span>
							</label>
							<label style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer" }}>
								<input type="checkbox" style={{ width: "10px", height: "10px" }} checked={transferType === "Others"} readOnly />
								<span>Others (Specify)</span>
								<span style={{ borderBottom: "1px solid #000", display: "inline-block", width: "100px", minHeight: "14px", marginLeft: "4px" }}>
									{transferType === "Others" && othersSpecify ? othersSpecify : "\u00a0"}
								</span>
							</label>
						</div>
					</div>
				</div>

				{/* Line items table */}
				<table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "7pt" }}>
					<colgroup>
						<col style={{ width: "18%" }} />
						<col style={{ width: "18%" }} />
						<col style={{ width: "34%" }} />
						<col style={{ width: "15%" }} />
						<col style={{ width: "15%" }} />
					</colgroup>
					<thead>
						<tr>
							<th className={th} style={{ backgroundColor: "#f0f0f0" }}>Date Acquired</th>
							<th className={th} style={{ backgroundColor: "#f0f0f0" }}>Property No.</th>
							<th className={th} style={{ backgroundColor: "#f0f0f0" }}>Description</th>
							<th className={th} style={{ backgroundColor: "#f0f0f0" }}>Amount</th>
							<th className={th} style={{ backgroundColor: "#f0f0f0" }}>Condition of PPE</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((line, idx) => (
							<tr key={idx} style={{ height: "16px" }}>
								<td className={cell}>{line ? fmtDate(line.dateAcquired) : "\u00a0"}</td>
								<td className={cell}>{line?.propertyNo || "\u00a0"}</td>
								<td className={cell}>{line?.description || "\u00a0"}</td>
								<td className={cell} style={{ textAlign: "right" }}>
									{line ? fmtAmount(line.amount) : "\u00a0"}
								</td>
								<td className={cell} style={{ textAlign: "center" }}>
									{line?.conditionOfPPE || "\u00a0"}
								</td>
							</tr>
						))}
					</tbody>
				</table>

				{/* Reason for Transfer */}
				<div style={{ padding: "6px", borderTop: "1px solid #000", fontSize: "7pt" }}>
					<div style={{ fontWeight: "bold", marginBottom: "4px" }}>Reason for Transfer:</div>
					<div style={{ borderBottom: "1px solid #000", minHeight: "14px" }}>
						{reasonForTransfer || "\u00a0"}
					</div>
				</div>

				{/* Signature Section */}
					<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "7pt", borderTop: "1px solid #000" }}>
    <colgroup>
        <col style={{ width: "10%" }} />
        <col style={{ width: "30%" }} />
        <col style={{ width: "30%" }} />
        <col style={{ width: "30%" }} />
    </colgroup>
    <tbody>
        <tr>
            <td style={{ padding: "2px 4px" }}></td>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Approved by:</td>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Released/Issued by:</td>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Received by:</td>
        </tr>
        <tr>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Signature:</td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{approvedBy?.sig || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{releasedBy?.sig || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{receivedBy?.sig || "\u00a0"}</div>
            </td>
        </tr>
        <tr>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Printed Name:</td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{approvedBy?.name || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{releasedBy?.name || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{receivedBy?.name || "\u00a0"}</div>
            </td>
        </tr>
        <tr>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Designation:</td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{approvedBy?.designation || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{releasedBy?.designation || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{receivedBy?.designation || "\u00a0"}</div>
            </td>
        </tr>
        <tr>
            <td style={{ padding: "2px 4px", fontWeight: "bold" }}>Date:</td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{fmtDate(approvedBy?.date) || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{fmtDate(releasedBy?.date) || "\u00a0"}</div>
            </td>
            <td style={{ padding: "2px 4px" }}>
                <div style={{ borderBottom: "1px solid #000", minHeight: "14px", marginRight: "8px" }}>{fmtDate(receivedBy?.date) || "\u00a0"}</div>
            </td>
        </tr>
    </tbody>
</table>
			</div>

			{/* Page number */}
			<div style={{ textAlign: "center", marginTop: "12px", fontSize: "7pt" }}>187</div>
		</div>
	)
}
