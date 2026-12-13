"use client"

import * as React from "react"

import { cn } from "@/core/lib/utils"

import { RecordTableViewport } from "./record-table-viewport"

function Table({
	className,
	containerClassName,
	sizing = "records",
	appearance = "default",
	stackOnSmallScreens = false,
	...props
}: React.ComponentProps<"table"> & {
	containerClassName?: string
	sizing?: "records" | "natural"
	appearance?: "default" | "source-document"
	stackOnSmallScreens?: boolean
}) {
	const useViewport =
		sizing === "records" || stackOnSmallScreens || appearance === "source-document"
	const Container = useViewport ? RecordTableViewport : "div"
	return (
		<Container
			data-slot="table-container"
			{...(useViewport ? { sizing, appearance, stackOnSmallScreens } : {})}
			className={cn(
				"bg-card relative w-full max-w-full min-w-0 overflow-x-auto",
				appearance === "default" && "rounded-xl border",
				containerClassName
			)}
		>
			<table
				data-slot="table"
				className={cn("w-full caption-bottom text-sm", className)}
				{...props}
			/>
		</Container>
	)
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
	return <thead data-slot="table-header" className={cn("[&_tr]:border-b", className)} {...props} />
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
	return <tbody data-slot="table-body" className={className} {...props} />
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
	return (
		<tfoot
			data-slot="table-footer"
			className={cn("bg-muted/50 border-t font-medium", className)}
			{...props}
		/>
	)
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
	return (
		<tr
			data-slot="table-row"
			className={cn(
				"hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors",
				className
			)}
			{...props}
		/>
	)
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
	return (
		<th
			data-slot="table-head"
			className={cn(
				"text-foreground h-10 px-2 py-2 text-left align-middle font-medium wrap-anywhere whitespace-normal [&:has([role=checkbox])]:pr-0",
				className
			)}
			{...props}
		/>
	)
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
	return (
		<td
			data-slot="table-cell"
			className={cn(
				"p-2 align-middle wrap-anywhere whitespace-normal [&.tabular-nums]:whitespace-nowrap [&:has([role=checkbox])]:pr-0",
				className
			)}
			{...props}
		/>
	)
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
	return (
		<caption
			data-slot="table-caption"
			className={cn("text-muted-foreground mt-4 text-sm", className)}
			{...props}
		/>
	)
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption }
