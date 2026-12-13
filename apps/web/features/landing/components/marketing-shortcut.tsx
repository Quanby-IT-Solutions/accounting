"use client"

import { useEffect, useRef, useState } from "react"

type InstallPrompt = Event & {
	prompt(): Promise<void>
	userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

const dismissalKey = "invoices-ph-marketing-shortcut-dismissed"

export function MarketingShortcut() {
	const [visible, setVisible] = useState(true)
	const [installPrompt, setInstallPrompt] = useState<InstallPrompt>()
	const instructions = useRef<HTMLDialogElement>(null)

	useEffect(() => {
		try {
			if (localStorage.getItem(dismissalKey) || matchMedia("(display-mode: standalone)").matches) {
				setVisible(false)
			}
		} catch {
			// The banner can still be dismissed for this visit when storage is disabled.
		}

		function onInstallPrompt(event: Event) {
			event.preventDefault()
			setInstallPrompt(event as InstallPrompt)
		}

		window.addEventListener("beforeinstallprompt", onInstallPrompt)
		return () => window.removeEventListener("beforeinstallprompt", onInstallPrompt)
	}, [])

	function dismiss() {
		setVisible(false)
		try {
			localStorage.setItem(dismissalKey, "1")
		} catch {
			// The in-memory dismissal still applies.
		}
	}

	async function addShortcut() {
		if (installPrompt) {
			setInstallPrompt(undefined)
			try {
				await installPrompt.prompt()
				if ((await installPrompt.userChoice).outcome === "accepted") dismiss()
				return
			} catch {
				// Fall back to the browser instructions when the prompt is unavailable.
			}
		}
		instructions.current?.showModal()
	}

	if (!visible) return null

	return (
		<aside className="marketing-shortcut" aria-label="Optional shortcut">
			<div className="marketing-shortcut-row">
				<p>Optional: add a shortcut to your mobile or desktop.</p>
				<div>
					<button
						type="button"
						className="marketing-button"
						aria-haspopup="dialog"
						aria-controls="marketing-shortcut-instructions"
						onClick={addShortcut}
					>
						Add shortcut
					</button>
					<button type="button" className="marketing-shortcut-dismiss" onClick={dismiss}>
						Not now
					</button>
				</div>
			</div>
			<dialog
				id="marketing-shortcut-instructions"
				className="marketing-shortcut-instructions"
				ref={instructions}
				aria-labelledby="marketing-shortcut-title"
			>
				<h2 id="marketing-shortcut-title">Add a shortcut</h2>
				<ol>
					<li>
						On Android in Chrome, tap the menu (⋮), then tap <strong>Install app</strong> or{" "}
						<strong>Add to Home screen</strong>.
					</li>
					<li>
						On an iPhone in Safari, tap <strong>Share</strong>, then{" "}
						<strong>Add to Home Screen</strong>.
					</li>
					<li>
						On a computer, look in the address bar or the browser menu for <strong>Install</strong>{" "}
						or <strong>Add to Dock</strong>.
					</li>
				</ol>
				<form method="dialog">
					<button className="marketing-button" type="submit">
						Close
					</button>
				</form>
			</dialog>
		</aside>
	)
}
