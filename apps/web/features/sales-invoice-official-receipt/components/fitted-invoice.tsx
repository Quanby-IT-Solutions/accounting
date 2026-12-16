"use client"

import { useLayoutEffect, useRef, useState } from "react"

import { fitInvoicePage, INVOICE_PAGE } from "../lib/fit-invoice-page"

/** The issued invoice scaled to fit the screen, and printed at its full size. */
export function FittedInvoice({ title, html }: { title: string; html: string }) {
	const container = useRef<HTMLDivElement>(null)
	const frame = useRef<HTMLIFrameElement>(null)
	const [space, setSpace] = useState({ width: 0, height: 0 })
	const [contentHeight, setContentHeight] = useState<number>(INVOICE_PAGE.height)

	useLayoutEffect(() => {
		const element = container.current
		if (!element) return
		const measure = () => setSpace({ width: element.clientWidth, height: element.clientHeight })
		measure()
		const observer = new ResizeObserver(measure)
		observer.observe(element)
		return () => observer.disconnect()
	}, [])

	const { scale, singlePage } = fitInvoicePage(space, contentHeight)
	const paperHeight = contentHeight + INVOICE_PAGE.margin * 2

	return (
		<div
			ref={container}
			data-single-page={singlePage}
			className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto data-[single-page=true]:overflow-hidden print:overflow-visible"
		>
			<div
				className="mx-auto print:m-0 print:h-auto! print:w-auto!"
				style={{
					width: (INVOICE_PAGE.width + INVOICE_PAGE.margin * 2) * scale,
					height: paperHeight * scale,
				}}
			>
				<div
					className="origin-top-left rounded-sm bg-white shadow-md print:transform-none! print:rounded-none print:p-0! print:shadow-none"
					style={{
						width: INVOICE_PAGE.width + INVOICE_PAGE.margin * 2,
						height: paperHeight,
						padding: INVOICE_PAGE.margin,
						transform: `scale(${scale})`,
					}}
				>
					{/* Same-origin only lets this page measure the invoice; scripts stay blocked. */}
					<iframe
						ref={frame}
						title={title}
						sandbox="allow-same-origin"
						referrerPolicy="no-referrer"
						scrolling="no"
						className="block border-0 bg-white"
						style={{ width: INVOICE_PAGE.width, height: contentHeight }}
						srcDoc={html}
						onLoad={() => {
							const height = frame.current?.contentDocument?.body.scrollHeight
							if (height) setContentHeight(Math.max(height, INVOICE_PAGE.height))
						}}
					/>
				</div>
			</div>
		</div>
	)
}
