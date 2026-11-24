"use client"

import {
	Delete02Icon,
	Download01Icon,
	Edit,
	Eye,
	PrinterIcon,
	TaskDone01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DropdownMenuItem, DropdownMenuSeparator } from "@/core/components/ui/dropdown-menu"

import { BirFormRowActions } from "./bir-form-row-actions"

export type BirFormRowMenuState = "editable" | "filed" | "readonly"

const iconClass = "mr-2 h-4 w-4"

/**
 * The row action menu shared by the expanded-withholding returns (0619-E, 1601-EQ, 1604-E).
 * Item order, labels, icons and grouping are fixed here so the three tables stay identical.
 */
export function BirFormRowMenu({
	formNumber,
	state,
	busy,
	onOpen,
	onSaveFinal,
	onPrint,
	onDownload,
	onDelete,
}: {
	formNumber: string
	state: BirFormRowMenuState
	busy?: boolean
	onOpen: () => void
	onSaveFinal?: () => void
	onPrint: () => void
	onDownload: () => void
	onDelete?: () => void
}) {
	const editable = state === "editable"

	return (
		<BirFormRowActions formNumber={formNumber} disabled={busy}>
			<DropdownMenuItem onClick={onOpen}>
				<HugeiconsIcon icon={editable ? Edit : Eye} className={iconClass} aria-hidden="true" />
				{editable ? "Edit Form" : "Open Form"}
			</DropdownMenuItem>
			{editable && onSaveFinal ? (
				<DropdownMenuItem onClick={onSaveFinal}>
					<HugeiconsIcon icon={TaskDone01Icon} className={iconClass} aria-hidden="true" />
					Save as Final Record
				</DropdownMenuItem>
			) : null}
			<DropdownMenuSeparator />
			<DropdownMenuItem onClick={onPrint}>
				<HugeiconsIcon icon={PrinterIcon} className={iconClass} aria-hidden="true" />
				Print
			</DropdownMenuItem>
			<DropdownMenuItem onClick={onDownload}>
				<HugeiconsIcon icon={Download01Icon} className={iconClass} aria-hidden="true" />
				Download PDF
			</DropdownMenuItem>
			{state === "filed" && onDelete ? (
				<>
					<DropdownMenuSeparator />
					<DropdownMenuItem variant="destructive" onClick={onDelete}>
						<HugeiconsIcon icon={Delete02Icon} className={iconClass} aria-hidden="true" />
						Delete
					</DropdownMenuItem>
				</>
			) : null}
		</BirFormRowActions>
	)
}
