"use client"

import { Button } from "@/core/components/ui/button"
import type { GamTableField } from "@/features/gam/components/gam-report-workbench"

interface RISFormProps {
	form: Record<string, string>
	setForm: (form: Record<string, string>) => void
	tableRows: Record<string, string>[]
	setTableRows: (rows: Record<string, string>[]) => void
	tableFields: GamTableField[]
	onAddRow: () => void
	onRemoveRow: (index: number) => void
	errors?: Record<string, string>
}

export function RISForm({
	form,
	setForm,
	tableRows,
	setTableRows,
	tableFields,
	onAddRow,
	onRemoveRow,
	errors,
}: RISFormProps) {
	const updateField = (field: string, value: string) => {
		setForm({ ...form, [field]: value })
	}

	const updateTableRow = (rowIndex: number, field: string, value: string) => {
		setTableRows(tableRows.map((row, i) => (i === rowIndex ? { ...row, [field]: value } : row)))
	}

	const InputField = ({
		field,
		label,
		type = "text",
		placeholder,
		required,
		className = "",
		value,
		onChange,
	}: {
		field: string
		label: string
		type?: string
		placeholder?: string
		required?: boolean
		className?: string
		value?: string
		onChange?: (value: string) => void
	}) => {
		const fieldValue = value !== undefined ? value : (form[field] ?? "")
		const handleChange = onChange || (v => updateField(field, v))

		return (
			<div className={className}>
				<label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
					{label}
					{required && <span className="ml-0.5 text-rose-500 dark:text-rose-400">*</span>}
				</label>
				{type === "textarea" ? (
					<textarea
						value={fieldValue}
						onChange={e => handleChange(e.target.value)}
						placeholder={placeholder}
						rows={2}
						className="dark:border-border w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
					/>
				) : type === "date" ? (
					<input
						type="date"
						value={fieldValue}
						onChange={e => handleChange(e.target.value)}
						className="dark:border-border w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
					/>
				) : (
					<input
						type={type}
						value={fieldValue}
						onChange={e => handleChange(e.target.value)}
						placeholder={placeholder}
						className="dark:border-border w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
					/>
				)}
				{errors?.[field] && (
					<p className="mt-1 text-xs text-rose-500 dark:text-rose-400">{errors[field]}</p>
				)}
			</div>
		)
	}

	const SectionHeader = ({ title }: { title: string }) => (
		<div className="dark:border-border mb-3 flex items-center gap-2 border-b border-slate-300 pb-2">
			<h3 className="dark:text-foreground text-sm font-semibold tracking-wide text-slate-800 uppercase">
				{title}
			</h3>
		</div>
	)

	const SubSectionHeader = ({ title }: { title: string }) => (
		<div className="dark:bg-muted/65 mb-2 rounded bg-slate-100 px-3 py-1.5">
			<h4 className="text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
				{title}
			</h4>
		</div>
	)

	return (
		<div className="space-y-5">
			{/* Section 1: Document Information */}
			<div className="bg-background dark:border-border rounded-lg border border-slate-300 p-4">
				<SectionHeader title="Document Information" />
				<div className="grid gap-4 md:grid-cols-3">
					<InputField
						field="entityName"
						label="Entity Name"
						required
						placeholder="e.g., State University"
						className="md:col-span-2"
					/>
					<InputField field="fundCluster" label="Fund Cluster" required placeholder="e.g., NTF" />
				</div>
				<div className="mt-3 grid gap-4 md:grid-cols-2">
					<InputField field="risNo" label="RIS No." required placeholder="e.g., RIS-2026-001" />
					<InputField
						field="rcCode"
						label="Responsibility Center Code"
						required
						placeholder="e.g., RC-001"
					/>
				</div>
			</div>

			{/* Section 2: Requesting Office */}
			<div className="bg-background dark:border-border rounded-lg border border-slate-300 p-4">
				<SectionHeader title="Requesting Office" />
				<div className="grid gap-4 md:grid-cols-2">
					<InputField
						field="division"
						label="Division"
						required
						placeholder="e.g., Academic Affairs"
					/>
					<InputField
						field="office"
						label="Office"
						required
						placeholder="e.g., Office of the Dean"
					/>
				</div>
			</div>

			{/* Section 3: Item Details (Table) - MOVED BEFORE PURPOSE */}
			<div className="bg-background dark:border-border rounded-lg border border-slate-300 p-4">
				<SectionHeader title="Item Details" />
				{tableRows.map((row, rowIndex) => (
					<div
						key={rowIndex}
						className="dark:border-border mb-4 rounded border border-slate-200 last:mb-0"
					>
						<div className="bg-muted dark:border-border flex items-center justify-between border-b border-slate-200 px-3 py-2">
							<span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
								Item #{rowIndex + 1}
							</span>
							{tableRows.length > 1 && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => onRemoveRow(rowIndex)}
									className="h-7 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
								>
									Remove
								</Button>
							)}
						</div>
						<div className="p-3">
							{/* Requisition Group */}
							<SubSectionHeader title="Requisition" />
							<div className="mb-3 grid gap-3 md:grid-cols-4">
								<InputField
									field="stockNo"
									label="Stock No."
									required
									placeholder="e.g., S-001"
									value={row.stockNo ?? ""}
									onChange={v => updateTableRow(rowIndex, "stockNo", v)}
								/>
								<InputField
									field="unit"
									label="Unit"
									required
									placeholder="e.g., pcs"
									value={row.unit ?? ""}
									onChange={v => updateTableRow(rowIndex, "unit", v)}
								/>
								<InputField
									field="description"
									label="Description"
									required
									placeholder="Item description"
									value={row.description ?? ""}
									onChange={v => updateTableRow(rowIndex, "description", v)}
									className="md:col-span-2"
								/>
								<InputField
									field="quantity"
									label="Quantity"
									required
									placeholder="e.g., 10"
									value={row.quantity ?? ""}
									onChange={v => updateTableRow(rowIndex, "quantity", v)}
								/>
							</div>

							{/* Stock Available? Group */}
							<SubSectionHeader title="Stock Available?" />
							<div className="mb-3 grid gap-3 md:grid-cols-2">
								<InputField
									field="stockYes"
									label="Yes"
									placeholder="✓"
									value={row.stockYes ?? ""}
									onChange={v => updateTableRow(rowIndex, "stockYes", v)}
								/>
								<InputField
									field="stockNo_"
									label="No"
									placeholder="✓"
									value={row.stockNo_ ?? ""}
									onChange={v => updateTableRow(rowIndex, "stockNo_", v)}
								/>
							</div>

							{/* Issue Group */}
							<SubSectionHeader title="Issue" />
							<div className="grid gap-3 md:grid-cols-2">
								<InputField
									field="issueQuantity"
									label="Quantity"
									required
									placeholder="e.g., 5"
									value={row.issueQuantity ?? ""}
									onChange={v => updateTableRow(rowIndex, "issueQuantity", v)}
								/>
								<InputField
									field="remarks"
									label="Remarks"
									type="textarea"
									placeholder="Notes..."
									value={row.remarks ?? ""}
									onChange={v => updateTableRow(rowIndex, "remarks", v)}
								/>
							</div>
						</div>
					</div>
				))}
				<Button
					type="button"
					variant="outline"
					onClick={onAddRow}
					className="hover:bg-muted dark:hover:text-foreground mt-3 w-full border-2 border-dashed text-slate-600 hover:text-slate-800 dark:text-slate-300"
				>
					+ Add Item Row
				</Button>
			</div>

			{/* Section 4: Purpose */}
			<div className="bg-background dark:border-border rounded-lg border border-slate-300 p-4">
				<SectionHeader title="Purpose" />
				<InputField
					field="purpose"
					label="Purpose of Requisition"
					type="textarea"
					required
					placeholder="Describe the purpose of this requisition..."
				/>
			</div>

			{/* Section 5: Signatories */}
			<div className="bg-background dark:border-border rounded-lg border border-slate-300 p-4">
				<SectionHeader title="Signatories" />
				<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
					{/* Requested By */}
					<div className="bg-muted dark:border-border rounded-lg border border-slate-200 p-3">
						<h4 className="dark:border-border mb-2 border-b border-slate-200 pb-1 text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
							Requested By
						</h4>
						<div className="space-y-2">
							<InputField field="requestedBy" label="Printed Name" required />
							<InputField field="requestedByDesig" label="Designation" required />
							<InputField field="requestedByDate" label="Date" type="date" required />
						</div>
					</div>

					{/* Approved By */}
					<div className="bg-muted dark:border-border rounded-lg border border-slate-200 p-3">
						<h4 className="dark:border-border mb-2 border-b border-slate-200 pb-1 text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
							Approved By
						</h4>
						<div className="space-y-2">
							<InputField field="approvedBy" label="Printed Name" required />
							<InputField field="approvedByDesig" label="Designation" required />
							<InputField field="approvedByDate" label="Date" type="date" required />
						</div>
					</div>

					{/* Issued By */}
					<div className="bg-muted dark:border-border rounded-lg border border-slate-200 p-3">
						<h4 className="dark:border-border mb-2 border-b border-slate-200 pb-1 text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
							Issued By
						</h4>
						<div className="space-y-2">
							<InputField field="issuedBy" label="Printed Name" required />
							<InputField field="issuedByDesig" label="Designation" required />
							<InputField field="issuedByDate" label="Date" type="date" required />
						</div>
					</div>

					{/* Received By */}
					<div className="bg-muted dark:border-border rounded-lg border border-slate-200 p-3">
						<h4 className="dark:border-border mb-2 border-b border-slate-200 pb-1 text-xs font-semibold text-slate-700 uppercase dark:text-slate-300">
							Received By
						</h4>
						<div className="space-y-2">
							<InputField field="receivedBy" label="Printed Name" required />
							<InputField field="receivedByDesig" label="Designation" required />
							<InputField field="receivedByDate" label="Date" type="date" required />
						</div>
					</div>
				</div>
			</div>
		</div>
	)
}
