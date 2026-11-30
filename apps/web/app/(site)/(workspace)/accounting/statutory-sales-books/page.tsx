"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { orpc } from "@/services/orpc/client"

const BOOKS = [
	["senior_citizen", "Senior Citizen Sales Book"],
	["pwd", "PWD Sales Book"],
	["national_athlete_coach", "NAAC Sales Book"],
	["solo_parent", "Solo Parent Sales Book"],
	["mov", "MOV Sales Book"],
] as const

export default function StatutorySalesBooksPage() {
	const today = new Date().toISOString().slice(0, 10)
	const [book, setBook] = useState<(typeof BOOKS)[number][0]>("senior_citizen")
	const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
	const [to, setTo] = useState(today)
	const [query, setQuery] = useState({ book, from, to })
	const schema = useQuery(orpc.einvoiceFunctional.schemaStatus.queryOptions())
	const report = useQuery({
		...orpc.einvoiceFunctional.statutoryBook.queryOptions({
			input: query,
		}),
		enabled: schema.data?.birFunctional === true,
	})
	const title = BOOKS.find(item => item[0] === query.book)?.[1] ?? "Statutory Sales Book"
	const rows = report.data ?? []

	function exportCsv() {
		const header = [
			"Date",
			"Beneficiary name",
			"ID no.",
			"TIN",
			"Invoice no.",
			"Gross sales",
			"VAT-exempt amount",
			"Discount",
			"Net",
		]
		const body = rows.map(row =>
			[
				row.transactionDate,
				row.beneficiaryName,
				row.idNo,
				row.tin ?? "",
				row.invoiceNo,
				row.grossSales,
				row.vatExemptAmount,
				row.discount,
				row.net,
			]
				.map(value => `"${String(value).replaceAll('"', '""')}"`)
				.join(",")
		)
		const blob = new Blob([[header.join(","), ...body].join("\n")], { type: "text/csv" })
		const url = URL.createObjectURL(blob)
		const link = document.createElement("a")
		link.href = url
		link.download = `${query.book}-sales-book.csv`
		link.click()
		URL.revokeObjectURL(url)
	}

	return (
		<main className="space-y-4 p-4" aria-labelledby="statutory-book-title">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 id="statutory-book-title" className="text-xl font-semibold">
						{title}
					</h1>
					<p className="text-muted-foreground text-sm">
						Separate books for Senior Citizen, PWD, NAAC, Solo Parent, and MOV sales.
					</p>
				</div>
				<div className="flex gap-2">
					<Button type="button" variant="outline" onClick={() => window.print()}>
						Print
					</Button>
					<Button type="button" variant="outline" disabled={rows.length === 0} onClick={exportCsv}>
						Export
					</Button>
				</div>
			</div>
			<form
				className="grid gap-3 sm:grid-cols-4"
				onSubmit={event => {
					event.preventDefault()
					setQuery({ book, from, to })
				}}
			>
				<div className="space-y-1.5">
					<Label htmlFor="statutory-book">Book</Label>
					<select
						id="statutory-book"
						className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
						value={book}
						onChange={event => setBook(event.target.value as (typeof BOOKS)[number][0])}
					>
						{BOOKS.map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="statutory-from">From</Label>
					<Input
						id="statutory-from"
						type="date"
						value={from}
						onChange={event => setFrom(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="statutory-to">To</Label>
					<Input
						id="statutory-to"
						type="date"
						value={to}
						onChange={event => setTo(event.target.value)}
					/>
				</div>
				<Button type="submit" className="self-end">
					Show book
				</Button>
			</form>
			{schema.data && !schema.data.birFunctional ? (
				<p role="status" className="rounded-md border p-4 text-sm">
					These statutory sales books need a database update. The Sales Book Journal is unchanged.
				</p>
			) : report.isLoading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading {title}…
				</p>
			) : report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Unable to load this sales book.
				</p>
			) : rows.length === 0 ? (
				<p className="text-muted-foreground rounded-md border border-dashed p-6 text-sm">
					No {title} rows for this period.
				</p>
			) : (
				<div className="overflow-x-auto rounded-md border">
					<table className="w-full text-sm">
						<thead className="bg-muted/40 text-left">
							<tr>
								{[
									"Date",
									"Beneficiary name",
									"ID no.",
									"TIN",
									"Invoice no.",
									"Gross sales",
									"VAT-exempt amount",
									"Discount",
									"Net",
								].map(heading => (
									<th key={heading} className="px-3 py-2 font-medium">
										{heading}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.map(row => (
								<tr key={`${row.invoiceNo}-${row.idNo}`} className="border-t">
									<td className="px-3 py-2">{row.transactionDate}</td>
									<td className="px-3 py-2">{row.beneficiaryName}</td>
									<td className="px-3 py-2">{row.idNo}</td>
									<td className="px-3 py-2">{row.tin || "—"}</td>
									<td className="px-3 py-2">{row.invoiceNo}</td>
									<td className="px-3 py-2 text-right">{row.grossSales}</td>
									<td className="px-3 py-2 text-right">{row.vatExemptAmount}</td>
									<td className="px-3 py-2 text-right">{row.discount}</td>
									<td className="px-3 py-2 text-right">{row.net}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	)
}
