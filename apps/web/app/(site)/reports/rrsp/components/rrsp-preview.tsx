type RrspPreviewItem = {
	itemDescription?: string
	quantity?: string
	icsNo?: string
	endUser?: string
	remarks?: string
}

type RrspPreviewProps = {
	entityName: string
	reportDate: string
	rrspNo: string
	returnedBy: string
	returnedDate: string
	receivedBy: string
	receivedDate: string
	items: RrspPreviewItem[]
}

function fmt(value: string) {
	if (!value) return ""
	const d = new Date(value)
	return isNaN(d.getTime()) ? value : d.toLocaleDateString("en-PH")
}

export function RrspPreview({
	entityName,
	reportDate,
	rrspNo,
	returnedBy,
	returnedDate,
	receivedBy,
	receivedDate,
	items,
}: RrspPreviewProps) {
	return (
		<div className="w-full text-[11px] font-serif text-black leading-tight">
			<div className="border border-black">
				<div className="text-center py-2 font-bold text-[12px] border-b border-black uppercase tracking-wide">
					Receipt of Returned Semi-Expendable Property
				</div>

				<div className="grid grid-cols-[1fr_auto] border-b border-black">
					<div className="px-2 py-1 border-r border-black">
						<span className="font-bold">Entity Name: </span>
						<span>{entityName}</span>
					</div>
					<div className="px-2 py-1 min-w-45">
						<div className="grid grid-cols-[auto_1fr]">
							<span className="font-bold pr-1">Date:</span>
							<span>{fmt(reportDate)}</span>
						</div>
						<div className="grid grid-cols-[auto_1fr] border-t border-black mt-0.5 pt-0.5">
							<span className="font-bold pr-1">RRSP No.:</span>
							<span>{rrspNo}</span>
						</div>
					</div>
				</div>

				<div className="text-center py-1 italic border-b border-black text-[10px]">
					This is to acknowledge receipt of the returned Semi-expendable Property
				</div>

				<table className="w-full border-collapse text-[10px]">
					<thead>
						<tr className="bg-gray-100">
							<th className="border border-black px-1 py-1 text-center font-bold w-[28%]">
								Item Description
							</th>
							<th className="border border-black px-1 py-1 text-center font-bold w-[12%]">
								Quantity
							</th>
							<th className="border border-black px-1 py-1 text-center font-bold w-[15%]">
								ICS No.
							</th>
							<th className="border border-black px-1 py-1 text-center font-bold w-[25%]">
								End User
							</th>
							<th className="border border-black px-1 py-1 text-center font-bold w-[20%]">
								Remarks
							</th>
						</tr>
					</thead>
					<tbody>
						{items.length > 0
							? items.map((item, i) => (
									<tr key={i}>
										<td className="border border-black px-1 py-1">{item.itemDescription ?? ""}</td>
										<td className="border border-black px-1 py-1 text-center">
											{item.quantity
												? Number(item.quantity).toLocaleString("en-PH", {
														minimumFractionDigits: 2,
													})
												: ""}
										</td>
										<td className="border border-black px-1 py-1">{item.icsNo ?? ""}</td>
										<td className="border border-black px-1 py-1">{item.endUser ?? ""}</td>
										<td className="border border-black px-1 py-1">{item.remarks ?? ""}</td>
									</tr>
								))
							: Array.from({ length: 8 }).map((_, i) => (
									<tr key={i} className="h-6">
										<td className="border border-black px-1 py-1">&nbsp;</td>
										<td className="border border-black px-1 py-1">&nbsp;</td>
										<td className="border border-black px-1 py-1">&nbsp;</td>
										<td className="border border-black px-1 py-1">&nbsp;</td>
										<td className="border border-black px-1 py-1">&nbsp;</td>
									</tr>
								))}
					</tbody>
				</table>

				<div className="grid grid-cols-2 border-t border-black">
					<div className="px-3 py-3 border-r border-black">
						<div className="text-[10px] mb-4">Returned by:</div>
						<div className="border-b border-black w-44 mx-auto mb-0.5" />
						<div className="text-center text-[10px] font-bold">{returnedBy || "End User"}</div>
						<div className="mt-3 border-b border-black w-44 mx-auto mb-0.5" />
						<div className="text-center text-[10px]">{fmt(returnedDate) || "Date"}</div>
					</div>
					<div className="px-3 py-3">
						<div className="text-[10px] mb-4">Received by:</div>
						<div className="border-b border-black w-44 mx-auto mb-0.5" />
						<div className="text-center text-[10px] font-bold">
							{receivedBy || "Head, Property and/or Supply Division/Unit"}
						</div>
						<div className="mt-3 border-b border-black w-44 mx-auto mb-0.5" />
						<div className="text-center text-[10px]">{fmt(receivedDate) || "Date"}</div>
					</div>
				</div>
			</div>
		</div>
	)
}