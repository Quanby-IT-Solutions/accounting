"use client"

import { useState } from "react"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { format } from "date-fns"

import { Button } from "@/core/components/ui/button"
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
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="outline"
					className="w-full justify-start border border-input bg-background px-3 text-sm font-normal"
				>
					<HugeiconsIcon icon={Calendar03Icon} className="mr-2 size-4 shrink-0 opacity-50" />
					{value ? format(new Date(value), "MMM dd, yyyy") : placeholder}
				</Button>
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
