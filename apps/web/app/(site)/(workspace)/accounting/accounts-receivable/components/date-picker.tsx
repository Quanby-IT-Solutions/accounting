"use client"

import { useState } from "react"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"

import { Calendar } from "@/core/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"

export function DatePicker({
	value,
	onChange,
	placeholder = "Pick a date",
}: {
	value: string
	onChange: (v: string) => void
	placeholder?: string
}) {
	const [open, setOpen] = useState(false)
	const selected = value ? new Date(value) : undefined
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				type="button"
				className="border-input bg-background hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 inline-flex w-full items-center justify-start gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-normal whitespace-nowrap transition-all outline-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50"
			>
				<HugeiconsIcon icon={Calendar03Icon} className="mr-1 size-4 shrink-0 opacity-50" />
				{value ? format(new Date(value), "MMM dd, yyyy") : placeholder}
			</PopoverTrigger>
			<PopoverContent className="w-auto p-0" align="start">
				<Calendar
					mode="single"
					selected={selected}
					onSelect={date => {
						onChange(date ? format(date, "MM/dd/yyyy") : "")
						setOpen(false)
					}}
					initialFocus
				/>
			</PopoverContent>
		</Popover>
	)
}
