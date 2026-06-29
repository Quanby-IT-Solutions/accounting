"use client"

import type { RISFormData, RISRow, RISSignatory } from "@/features/gam/types/ris-types"

interface RISPreviewProps {
	data: RISFormData
	tableRows: RISRow[]
}

export function RISPreview({ data, tableRows }: RISPreviewProps) {
	return (
		<>
			{/* Print styles */}
			<style>{`
        @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;1,400&family=Source+Code+Pro:wght@400;500&display=swap');

        @media print {
          .no-print { display: none !important; }
          body { background: white !important; }
          .print-container { box-shadow: none !important; margin: 0 !important; padding: 0 !important; }
        }
        body { font-family: 'EB Garamond', serif; }
        input, textarea, select { font-family: 'Source Code Pro', monospace; font-size: 11px; }
      `}</style>

			<div
				className="print-container bg-background mx-auto border border-gray-400 p-6"
				style={{ fontFamily: "'EB Garamond', serif", maxWidth: "210mm" }}
			>
				{/* Header */}
				<div className="mb-1 text-right text-xs text-gray-500 italic">Appendix 63</div>
				<h2 className="mb-4 text-center text-sm font-bold tracking-widest uppercase">
					REQUISITION AND ISSUE SLIP
				</h2>

				{/* Entity & Fund Cluster */}
				<div className="mb-1 flex justify-between gap-4">
					<div className="flex flex-1 items-end gap-1 text-xs">
						<span className="font-medium whitespace-nowrap">Entity Name :</span>
						<span className="min-h-[16px] flex-1 border-b border-gray-500 px-1">
							{data.entityName}
						</span>
					</div>
					<div className="flex items-end gap-1 text-xs">
						<span className="font-medium whitespace-nowrap">Fund Cluster :</span>
						<span className="min-h-[16px] w-40 border-b border-gray-500 px-1">
							{data.fundCluster}
						</span>
					</div>
				</div>

				{/* Division / Office / RCC / RIS No */}
				<div className="mb-2 flex gap-4 text-xs">
					<div className="flex-1 space-y-0.5">
						<div className="flex items-end gap-1">
							<span className="font-medium">Division :</span>
							<span className="min-h-[16px] flex-1 border-b border-gray-500 px-1">
								{data.division}
							</span>
						</div>
						<div className="flex items-end gap-1">
							<span className="font-medium">Office :</span>
							<span className="min-h-[16px] flex-1 border-b border-gray-500 px-1">
								{data.office}
							</span>
						</div>
					</div>
					<div className="flex-1 space-y-0.5">
						<div className="flex items-end gap-1">
							<span className="font-medium whitespace-nowrap">Responsibility Center Code :</span>
							<span className="min-h-[16px] flex-1 border-b border-gray-500 px-1">
								{data.rcCode}
							</span>
						</div>
						<div className="flex items-end gap-1">
							<span className="font-medium whitespace-nowrap">RIS No. :</span>
							<span className="min-h-[16px] flex-1 border-b border-gray-500 px-1">
								{data.risNo}
							</span>
						</div>
					</div>
				</div>

				{/* Table */}
				<table className="mb-2 w-full border-collapse border border-gray-400 text-xs">
					<thead>
						<tr>
							<th
								colSpan={4}
								className="border border-gray-400 bg-gray-50 py-1 text-center font-semibold italic"
							>
								Requisition
							</th>
							<th
								colSpan={2}
								className="border border-gray-400 bg-gray-50 py-1 text-center font-semibold italic"
							>
								Stock Available?
							</th>
							<th
								colSpan={2}
								className="border border-gray-400 bg-gray-50 py-1 text-center font-semibold italic"
							>
								Issue
							</th>
						</tr>
						<tr className="bg-gray-50">
							<th className="w-16 border border-gray-400 px-1 py-1 text-center font-medium">
								Stock No.
							</th>
							<th className="w-12 border border-gray-400 px-1 py-1 text-center font-medium">
								Unit
							</th>
							<th className="border border-gray-400 px-1 py-1 font-medium">Description</th>
							<th className="w-16 border border-gray-400 px-1 py-1 text-center font-medium">
								Quantity
							</th>
							<th className="w-12 border border-gray-400 px-1 py-1 text-center font-medium">Yes</th>
							<th className="w-12 border border-gray-400 px-1 py-1 text-center font-medium">No</th>
							<th className="w-16 border border-gray-400 px-1 py-1 text-center font-medium">
								Quantity
							</th>
							<th className="w-20 border border-gray-400 px-1 py-1 text-center font-medium">
								Remarks
							</th>
						</tr>
					</thead>
					<tbody>
						{tableRows.length > 0
							? tableRows.map((row, index) => (
									<tr key={index}>
										<td className="h-7 border border-gray-300 px-1 py-0.5">{row.stockNo}</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5 text-center">
											{row.unit}
										</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5">{row.description}</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5 text-center">
											{row.quantity}
										</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5 text-center">
											{row.stockYes}
										</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5 text-center">
											{row.stockNo_}
										</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5 text-center">
											{row.issueQuantity}
										</td>
										<td className="h-7 border border-gray-300 px-1 py-0.5">{row.remarks}</td>
									</tr>
								))
							: // Show 1 empty row when no data
								Array.from({ length: 1 }).map((_, index) => (
									<tr key={index}>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
										<td className="h-7 border border-gray-300 px-1 py-0.5"></td>
									</tr>
								))}
					</tbody>
				</table>

				{/* Purpose */}
				<div className="mb-4 text-xs">
					<div className="flex items-start gap-2">
						<span className="pt-0.5 font-medium whitespace-nowrap">Purpose:</span>
						<div className="min-h-[60px] flex-1 border-t border-b border-gray-400 py-1">
							{data.purpose}
						</div>
					</div>
				</div>

				{/* Signatories Table */}
				<table className="w-full border-collapse border border-gray-400 text-xs">
					<thead>
						<tr className="bg-gray-50">
							<th className="w-24 border border-gray-400 px-1 py-1 text-left font-medium">
								Signature :
							</th>
							<th className="border border-gray-400 px-1 py-1 text-left font-medium">
								Requested by:
							</th>
							<th className="border border-gray-400 px-1 py-1 text-left font-medium">
								Approved by:
							</th>
							<th className="border border-gray-400 px-1 py-1 text-left font-medium">Issued by:</th>
							<th className="border border-gray-400 px-1 py-1 text-left font-medium">
								Received by:
							</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td className="border border-gray-400 px-1 py-1 font-medium">Printed Name :</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.requestedBy}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.approvedBy}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.issuedBy}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.receivedBy}</td>
						</tr>
						<tr>
							<td className="border border-gray-400 px-1 py-1 font-medium">Designation :</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.requestedByDesig}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.approvedByDesig}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.issuedByDesig}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.receivedByDesig}</td>
						</tr>
						<tr>
							<td className="border border-gray-400 px-1 py-1 font-medium">Date :</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.requestedByDate}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.approvedByDate}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.issuedByDate}</td>
							<td className="h-7 border border-gray-400 px-1 py-1">{data.receivedByDate}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</>
	)
}
