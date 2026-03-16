import React from "react"

type RpcppeLine = {
	article?: string
	description?: string
	propertyNumber?: string
	unitOfMeasure?: string
	unitValue: string
	quantityPerPropertyCard: string
	quantityPerPhysicalCount: string
	shortageOverageQuantity: string
	shortageOverageValue: string
	remarks?: string
}

export type RpcppePreviewProps = {
	rpcppeNo?: string
	typeOfPropertyPlantEquipment?: string
	fundCluster?: string
	nameOfAccountableOfficer?: string
	officialDesignation?: string
	entityName?: string
	dateOfAssumption?: string
	inventoryCommitteeSignature?: string
	headOfAgencySignature?: string
	coaRepresentativeSignature?: string
	lines: RpcppeLine[]
}

const FIXED_ROWS = 15
const b = "1px solid #000"
const bThick = "2px solid #000"

function fmtDate(value?: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

function fmtNum(value: string) {
	const n = Number(value)
	return Number.isNaN(n) ? value : n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function Underline({ children, width }: { children: React.ReactNode; width?: string }) {
	return (
		<span
			style={{
				display: "inline-block",
				borderBottom: b,
				minWidth: width ?? "80px",
				textAlign: "center",
				lineHeight: 1.5,
			}}
		>
			{children}
		</span>
	)
}

export function RpcppePreview({
	rpcppeNo = "Auto-generated",
	typeOfPropertyPlantEquipment = "",
	fundCluster = "",
	nameOfAccountableOfficer = "",
	officialDesignation = "",
	entityName = "",
	dateOfAssumption = "",
	inventoryCommitteeSignature = "",
	headOfAgencySignature = "",
	coaRepresentativeSignature = "",
	lines,
}: RpcppePreviewProps) {
	const rows = Array.from({ length: FIXED_ROWS }, (_, i) => lines[i] ?? null)

	const fs = "7.5pt"

	const thStyle: React.CSSProperties = {
		border: b,
		padding: "3px 4px",
		fontSize: "7pt",
		fontWeight: "bold",
		textAlign: "center",
		verticalAlign: "middle",
		backgroundColor: "#fff",
		lineHeight: 1.3,
	}

	const tdStyle: React.CSSProperties = {
		border: b,
		padding: "1px 3px",
		fontSize: fs,
		verticalAlign: "top",
		height: "17px",
	}

	return (
		<div
			style={{
				width: "297mm",
				minHeight: "210mm",
				padding: "8mm 10mm",
				fontFamily: "Arial, sans-serif",
				fontSize: fs,
				backgroundColor: "#fff",
				boxSizing: "border-box",
				position: "relative",
			}}
		>
			{/* ── Appendix 73 ── */}
			<div style={{ position: "absolute", top: "8mm", right: "10mm", fontStyle: "italic", fontSize: "9pt" }}>
				Appendix 73
			</div>

			{/* ── Title ── */}
			<div
				style={{
					textAlign: "center",
					fontWeight: "bold",
					fontSize: "11pt",
					marginBottom: "3px",
					marginTop: "2px",
					lineHeight: 1.3,
				}}
			>
				REPORT ON THE PHYSICAL COUNT OF PROPERTY, PLANT AND EQUIPMENT
			</div>

			{/* ── Type of PPE ── */}
			<div style={{ textAlign: "center", marginBottom: "3px" }}>
				<Underline width="200px">{typeOfPropertyPlantEquipment || "\u00a0"}</Underline>
				<div style={{ fontSize: "7pt", fontStyle: "italic" }}>(Type of Property, Plant and Equipment)</div>
			</div>

			{/* ── As at ── */}
			<div style={{ textAlign: "center", marginBottom: "4px", fontSize: fs }}>
				<span style={{ fontWeight: "bold" }}>As at </span>
				<Underline width="110px">{"\u00a0"}</Underline>
			</div>

			{/* ── Fund Cluster ── */}
			<div style={{ marginBottom: "3px", fontSize: fs }}>
				<span style={{ fontWeight: "bold" }}>Fund Cluster : </span>
				<Underline width="150px">{fundCluster || "\u00a0"}</Underline>
			</div>

			{/* ── For which... ── */}
			<div style={{ marginBottom: "5px", fontSize: fs, lineHeight: 1.7 }}>
				<span style={{ fontWeight: "bold" }}>For which </span>
				<Underline width="110px">
					<span style={{ fontStyle: "italic" }}>{nameOfAccountableOfficer || "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Name of Accountable Officer)</span>
				<span> , </span>
				<Underline width="90px">
					<span style={{ fontStyle: "italic" }}>{officialDesignation || "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Official Designation)</span>
				<span> , </span>
				<Underline width="110px">
					<span style={{ fontStyle: "italic" }}>{entityName || "\u00a0"}</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Entity Name)</span>
				<span> is accountable, having assumed such accountability on </span>
				<Underline width="90px">
					<span style={{ fontStyle: "italic" }}>
						{dateOfAssumption ? fmtDate(dateOfAssumption) : "\u00a0"}
					</span>
				</Underline>
				<span style={{ fontStyle: "italic", fontSize: "7pt" }}> (Date of Assumption)</span>
			</div>

			{/* ── Main Table ── */}
			<table
				style={{
					width: "100%",
					borderCollapse: "collapse",
					tableLayout: "fixed",
					border: bThick,
				}}
			>
				<colgroup>
					<col style={{ width: "8%" }} />
					<col style={{ width: "20%" }} />
					<col style={{ width: "9%" }} />
					<col style={{ width: "6%" }} />
					<col style={{ width: "7%" }} />
					<col style={{ width: "10%" }} />
					<col style={{ width: "10%" }} />
					<col style={{ width: "8%" }} />
					<col style={{ width: "8%" }} />
					<col style={{ width: "14%" }} />
				</colgroup>

				<thead>
					{/* ── Header Row 1 ── */}
					<tr>
						<th rowSpan={2} style={thStyle}>
							ARTICLE
						</th>
						<th rowSpan={2} style={thStyle}>
							DESCRIPTION
						</th>
						<th rowSpan={2} style={thStyle}>
							PROPERTY NUMBER
						</th>
						<th rowSpan={2} style={thStyle}>
							UNIT OF MEASURE
						</th>
						<th rowSpan={2} style={thStyle}>
							UNIT VALUE
						</th>
						<th style={thStyle}>
							QUANTITY
							<br />
							<span style={{ fontWeight: "normal", fontSize: "6.5pt" }}>per</span>
							<br />
							PROPERTY CARD
						</th>
						<th style={thStyle}>
							QUANTITY
							<br />
							<span style={{ fontWeight: "normal", fontSize: "6.5pt" }}>per</span>
							<br />
							PHYSICAL COUNT
						</th>
						<th colSpan={2} style={thStyle}>
							SHORTAGE/OVERAGE
						</th>
						<th rowSpan={2} style={thStyle}>
							REMARKS
						</th>
					</tr>
					{/* ── Header Row 2 ── */}
					<tr>
						<th style={{ ...thStyle, fontWeight: "normal", fontStyle: "italic" }}>(Quantity)</th>
						<th style={{ ...thStyle, fontWeight: "normal", fontStyle: "italic" }}>(Quantity)</th>
						<th style={thStyle}>Quantity</th>
						<th style={thStyle}>Value</th>
					</tr>
				</thead>

				<tbody>
					{rows.map((line, idx) => (
						<tr key={idx}>
							<td style={tdStyle}>{line?.article || "\u00a0"}</td>
							<td style={tdStyle}>{line?.description || "\u00a0"}</td>
							<td style={tdStyle}>{line?.propertyNumber || "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "center" }}>{line?.unitOfMeasure || "\u00a0"}</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>
								{line ? fmtNum(line.unitValue) : "\u00a0"}
							</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>
								{line ? fmtNum(line.quantityPerPropertyCard) : "\u00a0"}
							</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>
								{line ? fmtNum(line.quantityPerPhysicalCount) : "\u00a0"}
							</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>
								{line ? fmtNum(line.shortageOverageQuantity) : "\u00a0"}
							</td>
							<td style={{ ...tdStyle, textAlign: "right" }}>
								{line ? fmtNum(line.shortageOverageValue) : "\u00a0"}
							</td>
							<td style={tdStyle}>{line?.remarks || "\u00a0"}</td>
						</tr>
					))}

					{/* ── Signature Row ── */}
					<tr>
						<td
							colSpan={4}
							style={{
								border: b,
								borderLeft: "none",
								padding: "5px 8px",
								verticalAlign: "top",
								fontSize: fs,
							}}
						>
							<div style={{ marginBottom: "16px" }}>Certified Correct by:</div>
							<div style={{ borderBottom: b, minHeight: "18px", marginBottom: "3px" }}>
								{inventoryCommitteeSignature || "\u00a0"}
							</div>
							<div style={{ fontSize: "6.5pt", textAlign: "center" }}>
								Signature over Printed Name of
								<br />
								Inventory Committee Chair and
								<br />
								Members
							</div>
						</td>
						<td
							colSpan={3}
							style={{ border: b, padding: "5px 8px", verticalAlign: "top", fontSize: fs }}
						>
							<div style={{ marginBottom: "16px" }}>Approved by:</div>
							<div style={{ borderBottom: b, minHeight: "18px", marginBottom: "3px" }}>
								{headOfAgencySignature || "\u00a0"}
							</div>
							<div style={{ fontSize: "6.5pt", textAlign: "center" }}>
								Signature over Printed Name of Head of
								<br />
								Agency/Entity or Authorized Representative
							</div>
						</td>
						<td
							colSpan={3}
							style={{
								border: b,
								borderRight: "none",
								padding: "5px 8px",
								verticalAlign: "top",
								fontSize: fs,
							}}
						>
							<div style={{ marginBottom: "16px" }}>Verified by:</div>
							<div style={{ borderBottom: b, minHeight: "18px", marginBottom: "3px" }}>
								{coaRepresentativeSignature || "\u00a0"}
							</div>
							<div style={{ fontSize: "6.5pt", textAlign: "center" }}>
								Signature over Printed Name of COA
								<br />
								Representative
							</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	)
}
