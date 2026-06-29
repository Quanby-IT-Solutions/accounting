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
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"

interface DataTableRowActionsProps<TData> {
	row: TData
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
	onView,
	onEdit,
	onDelete,
	customActions,
}: DataTableRowActionsProps<TData>) {
	return (
		<DropdownMenu>
			<Tooltip>
				<TooltipTrigger
					render={
						<DropdownMenuTrigger className="focus-visible:ring-ring hover:bg-accent hover:text-foreground-foreground data-[state=open]:bg-muted inline-flex h-8 w-8 items-center justify-center gap-2 rounded-md p-0 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-1 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0" />
					}
				>
					<>
						<HugeiconsIcon icon={MoreHorizontal} className="h-4 w-4" />
						<span className="sr-only">Open menu</span>
					</>
				</TooltipTrigger>
				<TooltipContent>Actions</TooltipContent>
			</Tooltip>
			<DropdownMenuContent align="end" className="w-40">
				{onView && (
					<DropdownMenuItem onClick={() => onView(row)}>
						<HugeiconsIcon icon={Eye} className="mr-2 h-4 w-4" />
						View
					</DropdownMenuItem>
				)}
				{onEdit && (
					<DropdownMenuItem onClick={() => onEdit(row)}>
						<HugeiconsIcon icon={Edit} className="mr-2 h-4 w-4" />
						Edit
					</DropdownMenuItem>
				)}
				{customActions && customActions.length > 0 && (
					<>
						<DropdownMenuSeparator />
						{customActions.map((action, index) => (
							<DropdownMenuItem key={index} onClick={() => action.onClick(row)}>
								{renderCustomActionIcon(action)}
								{action.label}
							</DropdownMenuItem>
						))}
					</>
				)}
				{onDelete && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={() => onDelete(row)} className="text-red-600">
							<HugeiconsIcon icon={Trash} className="mr-2 h-4 w-4" />
							Delete
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	)
}
