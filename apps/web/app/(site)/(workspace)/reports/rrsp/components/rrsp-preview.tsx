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
		<div className="document-paper w-full bg-white font-serif text-[11px] leading-tight text-black">
			<div className="border border-black">
				<div className="border-b border-black py-2 text-center text-[12px] font-bold tracking-wide uppercase">
					Receipt of Returned Semi-Expendable Property
				</div>

				<div className="grid grid-cols-[1fr_auto] border-b border-black">
					<div className="border-r border-black px-2 py-1">
						<span className="font-bold">Entity Name: </span>
						<span>{entityName}</span>
					</div>
					<div className="min-w-45 px-2 py-1">
						<div className="grid grid-cols-[auto_1fr]">
							<span className="pr-1 font-bold">Date:</span>
							<span>{fmt(reportDate)}</span>
						</div>
						<div className="mt-0.5 grid grid-cols-[auto_1fr] border-t border-black pt-0.5">
							<span className="pr-1 font-bold">RRSP No.:</span>
							<span>{rrspNo}</span>
						</div>
					</div>
				</div>

				<div className="border-b border-black py-1 text-center text-[10px] italic">
					This is to acknowledge receipt of the returned Semi-expendable Property
				</div>

				<table className="w-full border-collapse text-[10px]">
					<thead>
						<tr className="bg-gray-100">
							<th className="w-[28%] border border-black px-1 py-1 text-center font-bold">
								Item Description
							</th>
							<th className="w-[12%] border border-black px-1 py-1 text-center font-bold">
								Quantity
							</th>
							<th className="w-[15%] border border-black px-1 py-1 text-center font-bold">
								ICS No.
							</th>
							<th className="w-[25%] border border-black px-1 py-1 text-center font-bold">
								End User
							</th>
							<th className="w-[20%] border border-black px-1 py-1 text-center font-bold">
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
					<div className="border-r border-black px-3 py-3">
						<div className="mb-4 text-[10px]">Returned by:</div>
						<div className="mx-auto mb-0.5 w-44 border-b border-black" />
						<div className="text-center text-[10px] font-bold">{returnedBy || "End User"}</div>
						<div className="mx-auto mt-3 mb-0.5 w-44 border-b border-black" />
						<div className="text-center text-[10px]">{fmt(returnedDate) || "Date"}</div>
					</div>
					<div className="px-3 py-3">
						<div className="mb-4 text-[10px]">Received by:</div>
						<div className="mx-auto mb-0.5 w-44 border-b border-black" />
						<div className="text-center text-[10px] font-bold">
							{receivedBy || "Head, Property and/or Supply Division/Unit"}
						</div>
						<div className="mx-auto mt-3 mb-0.5 w-44 border-b border-black" />
						<div className="text-center text-[10px]">{fmt(receivedDate) || "Date"}</div>
					</div>
				</div>
			</div>
		</div>
	)
}
