"use client"

/** Saves generated PDF bytes into the user's downloads folder. */
export function downloadPdfBlob(blob: Blob, fileName: string) {
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	document.body.appendChild(link)
	link.click()
	link.remove()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Prints a generated PDF through a hidden frame so the workspace page is never replaced.
 * Browsers run print() asynchronously, so the frame is torn down on afterprint with a
 * timeout fallback for engines that never emit the event.
 */
export function printPdfBlob(blob: Blob) {
	const url = URL.createObjectURL(blob)
	const frame = document.createElement("iframe")
	frame.setAttribute("aria-hidden", "true")
	frame.style.position = "fixed"
	frame.style.right = "0"
	frame.style.bottom = "0"
	frame.style.width = "0"
	frame.style.height = "0"
	frame.style.border = "0"
	let cleaned = false
	const cleanup = () => {
		if (cleaned) return
		cleaned = true
		frame.remove()
		URL.revokeObjectURL(url)
	}
	frame.onload = () => {
		const view = frame.contentWindow
		if (!view) {
			cleanup()
			return
		}
		view.addEventListener("afterprint", cleanup, { once: true })
		view.focus()
		view.print()
	}
	frame.src = url
	document.body.appendChild(frame)
	window.setTimeout(cleanup, 60_000)
}
