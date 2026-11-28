"use client"

import type { ReactNode } from "react"
import {
	ArrowRight01Icon,
	Cancel01Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	Edit,
	Eye,
	MoreHorizontal,
	TaskDone01Icon,
	Trash,
	Undo02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"

interface DataTableRowActionsProps<TData> {
	row: TData
	label?: string
	children?: ReactNode
	onView?: (row: TData) => void
	onEdit?: (row: TData) => void
	onDelete?: (row: TData) => void
	customActions?: {
		label: string
		icon?: ReactNode
		onClick: (row: TData) => void
	}[]
}

function inferActionIcon(label: string) {
	const normalized = label.toLowerCase()

	if (normalized.includes("approve")) return CheckmarkCircle02Icon
	if (normalized.includes("submit")) return TaskDone01Icon
	if (normalized.includes("close")) return TaskDone01Icon
	if (normalized.includes("return")) return Undo02Icon
	if (normalized.includes("cancel")) return Cancel01Icon
	if (normalized.includes("transfer")) return ArrowRight01Icon
	if (normalized.includes("export") || normalized.includes("download")) return Download01Icon

	return null
}

function renderCustomActionIcon(action: { label: string; icon?: ReactNode }) {
	if (action.icon) return <span className="mr-2">{action.icon}</span>

	const Icon = inferActionIcon(action.label)
	return Icon ? <HugeiconsIcon icon={Icon} className="mr-2 h-4 w-4" /> : null
}

export function DataTableRowActions<TData>({
	row,
	label = "Actions",
	children,
	onView,
	onEdit,
	onDelete,
	customActions,
}: DataTableRowActionsProps<TData>) {
	return (
		<RowActionsMenu label={label}>
			{onView && (
				<Button type="button" variant="ghost" onClick={() => onView(row)}>
					<HugeiconsIcon icon={Eye} className="mr-2 h-4 w-4" />
					View
				</Button>
			)}
			{onEdit && (
				<Button type="button" variant="ghost" onClick={() => onEdit(row)}>
					<HugeiconsIcon icon={Edit} className="mr-2 h-4 w-4" />
					Edit
				</Button>
			)}
			{customActions?.map((action, index) => (
				<Button type="button" variant="ghost" key={index} onClick={() => action.onClick(row)}>
					{renderCustomActionIcon(action)}
					{action.label}
				</Button>
			))}
			{onDelete && (
				<Button type="button" variant="destructive" onClick={() => onDelete(row)}>
					<HugeiconsIcon icon={Trash} className="mr-2 h-4 w-4" />
					Delete
				</Button>
			)}
			{children}
		</RowActionsMenu>
	)
}
