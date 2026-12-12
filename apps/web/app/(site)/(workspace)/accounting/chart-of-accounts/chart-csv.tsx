"use client"

import { useState } from "react"
import { toast } from "sonner"

import {
	chartAccountImportSchema,
	chartImportColumns,
	type ChartAccountImport,
} from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import { getApiUrl } from "@/core/lib/utils"

import type { SetupRecord } from "../components/setup-module-page"

const normalize = (value: string) => value.trim().toLowerCase()

function exportRows(filename: string, rows: Array<readonly string[]>) {
	const encode = (value: string) => {
		const cell = /^\s*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
		return `"${cell.replaceAll('"', '""')}"`
	}
	downloadCsv(filename, rows.map(row => row.map(encode).join(",")).join("\r\n"))
}

async function chartRows(file: File) {
	if (!file.name.toLowerCase().endsWith(".csv") || file.size > 150_000)
		throw new Error("Select a CSV file up to 150 KB.")
	const XLSX = await import("xlsx")
	const workbook = XLSX.read(await file.text(), { type: "string", raw: true })
	const sheet = workbook.Sheets[workbook.SheetNames[0] ?? ""]
	if (!sheet) throw new Error("The file is empty.")
	const [header, ...rows] = XLSX.utils.sheet_to_json<string[]>(sheet, {
		header: 1,
		defval: "",
		blankrows: false,
		raw: true,
	})
	if (
		!header ||
		chartImportColumns.some(
			(label, index) => normalize(String(header[index] ?? "")) !== normalize(label)
		)
	)
		throw new Error("The header does not match the Chart of Accounts CSV template.")
	const imported = chartAccountImportSchema.safeParse({
		rows: rows.map((row, index) => {
			const [accountCode, accountName, accountClass, balance, posting] = row.map(value =>
				String(value).trim()
			)
			const postingValue = normalize(posting ?? "")
			if (!["yes", "no"].includes(postingValue))
				throw new Error(`CSV row ${index + 2} must use Yes or No in Posting Account.`)
			return {
				accountCode,
				accountName,
				accountType: normalize(accountClass ?? "").replaceAll(/\s+/g, "_"),
				normalBalance: normalize(balance ?? ""),
				isPostingAccount: postingValue === "yes",
			}
		}),
	})
	if (!imported.success) {
		const issue = imported.error.issues[0]
		const row = issue?.path[1]
		throw new Error(
			typeof row === "number"
				? `CSV row ${row + 2}. ${issue?.message}`
				: issue?.message || "Check the contents of the file."
		)
	}
	return imported.data
}

export function ChartCsv({
	records,
	refresh,
}: {
	records: SetupRecord[]
	refresh: () => Promise<void> | void
}) {
	const [open, setOpen] = useState(false)
	const [preview, setPreview] = useState<ChartAccountImport | null>(null)
	const [message, setMessage] = useState("")
	const [pending, setPending] = useState(false)
	async function choose(file: File | undefined) {
		setPreview(null)
		setMessage("")
		if (!file) return
		setPending(true)
		try {
			setPreview(await chartRows(file))
		} catch (error) {
			setMessage(getApiErrorMessage(error, "The CSV could not be read."))
		} finally {
			setPending(false)
		}
	}
	async function save() {
		if (!preview) return
		setPending(true)
		setMessage("")
		try {
			const response = await fetch(`${getApiUrl()}/setup/accounts/import`, {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(preview),
			})
			const body = await response.json().catch(() => null)
			if (!response.ok)
				throw new Error(getApiErrorMessage(body, "The accounts could not be imported."))
			setOpen(false)
			setPreview(null)
			toast.success(`Imported ${body.imported} account(s).`)
			await refresh()
		} catch (error) {
			setMessage(getApiErrorMessage(error, "The accounts could not be imported."))
		} finally {
			setPending(false)
		}
	}
	return (
		<>
			<div className="flex flex-wrap gap-2">
				<Button
					variant="outline"
					size="sm"
					onClick={() => {
						setPreview(null)
						setMessage("")
						setOpen(true)
					}}
				>
					Import accounts CSV
				</Button>
				<Button
					variant="outline"
					size="sm"
					disabled={!records.length}
					onClick={() =>
						exportRows("chart-of-accounts.csv", [
							chartImportColumns,
							...records.map(row =>
								[
									row.accountCode,
									row.accountName,
									row.accountType,
									row.normalBalance,
									row.isPostingAccount,
								].map(value => String(value ?? ""))
							),
						])
					}
				>
					Export accounts CSV
				</Button>
			</div>
			<Dialog
				open={open}
				onOpenChange={next => {
					if (!pending) setOpen(next)
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Import chart accounts</DialogTitle>
						<DialogDescription>
							Add up to 200 new accounts. Existing account codes will reject the import.
						</DialogDescription>
					</DialogHeader>
					<Button
						className="w-fit"
						variant="outline"
						onClick={() => exportRows("chart-account-template.csv", [chartImportColumns])}
					>
						Download CSV template
					</Button>
					<label className="grid gap-1 text-sm">
						Accounts file
						<input
							className="rounded border p-2"
							type="file"
							accept=".csv,text/csv"
							disabled={pending}
							onChange={event => void choose(event.target.files?.[0])}
						/>
					</label>
					{preview ? (
						<div className="grid gap-1 text-sm">
							<p>{preview.rows.length} accounts ready to import</p>
							<ul className="list-disc pl-5">
								{preview.rows.slice(0, 5).map((row, index) => (
									<li key={`${row.accountCode}-${index}`}>
										{row.accountCode} · {row.accountName}
									</li>
								))}
							</ul>
						</div>
					) : null}
					{message ? (
						<p role="alert" className="text-destructive text-sm">
							{message}
						</p>
					) : null}
					<DialogFooter>
						<Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
							Cancel
						</Button>
						<Button disabled={!preview || pending} onClick={() => void save()}>
							{pending ? "Working…" : "Import accounts"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
