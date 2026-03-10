"use client"

import { Edit, Eye, MoreHorizontal, Trash } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"

interface DataTableRowActionsProps<TData> {
	row: TData
	onView?: (row: TData) => void
	onEdit?: (row: TData) => void
	onDelete?: (row: TData) => void
	customActions?: {
		label: string
		icon?: React.ReactNode
		onClick: (row: TData) => void
	}[]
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
			<DropdownMenuTrigger className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 hover:bg-accent hover:text-accent-foreground h-8 w-8 p-0 data-[state=open]:bg-muted">
				<HugeiconsIcon icon={MoreHorizontal} className="h-4 w-4" />
				<span className="sr-only">Open menu</span>
			</DropdownMenuTrigger>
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
								{action.icon && <span className="mr-2">{action.icon}</span>}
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
