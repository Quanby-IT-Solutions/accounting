"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowUpRight01Icon, Copy01Icon, QrCodeIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { QRCodeSVG } from "qrcode.react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { env } from "@/env"

import {
	buyerLinkExpires,
	invoiceQrUrl,
	parseBuyerInvoiceQr,
	parseInvoiceQr,
	publicBuyerInvoiceUrl,
} from "../lib/invoice-qr-link"

type BuyerShareLink = {
	buyerUrl: string
	buyerQrUrl?: string
	expiresAt: string
	invoiceNo: string
}

type BuyerInvoiceLink = BuyerShareLink & { invoiceId: number; buyerQrUrl: string }

function BuyerQrLoading({ label = "Loading buyer QR code…" }: { label?: string }) {
	return (
		<div role="status" className="flex flex-col items-center gap-3">
			<div className="buyer-qr-scan" aria-hidden="true">
				<HugeiconsIcon icon={QrCodeIcon} className="size-12" strokeWidth={1.5} />
				<span className="buyer-qr-scan-line" />
			</div>
			<p className="text-muted-foreground text-sm">{label}</p>
		</div>
	)
}

async function copyBuyerLink(value: string) {
	try {
		if (!navigator.clipboard?.writeText) return false
		await navigator.clipboard.writeText(value)
		return true
	} catch {
		return false
	}
}

function copyMessage(copied: boolean) {
	return copied
		? "Buyer link copied."
		: "Copying was unavailable. Select and copy the buyer link below."
}

export function InvoiceBuyerShareHistory({
	mode,
	onReveal,
	onCreate,
}: {
	mode: "link" | "qr"
	onReveal?: () => Promise<BuyerShareLink | null>
	onCreate: () => Promise<BuyerShareLink>
}) {
	const title = mode === "qr" ? "Buyer QR code" : "Buyer link"
	const shareLabel = mode === "qr" ? "buyer QR code" : "buyer link"
	const [share, setShare] = useState<
		(Pick<BuyerShareLink, "invoiceNo" | "expiresAt"> & { url: string }) | null
	>(null)
	const [operation, setOperation] = useState<"reveal" | "create" | null>(onReveal ? "reveal" : null)
	const [unavailable, setUnavailable] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [copied, setCopied] = useState<string | null>(null)
	const operations = useRef({ reveal: onReveal, create: onCreate })
	operations.current = { reveal: onReveal, create: onCreate }
	const pending = useRef<Promise<BuyerShareLink | null> | null>(null)
	const busy = operation !== null
	const revealsExistingShare = !unavailable && Boolean(onReveal)
	const shareAction = revealsExistingShare ? "Retry" : "Create new"

	useEffect(() => {
		if (!share) return
		const timeout = window.setTimeout(
			() => {
				if (Date.parse(share.expiresAt) > Date.now()) return
				setShare(null)
				setCopied(null)
				if (operations.current.reveal) setOperation("reveal")
				else setUnavailable(true)
			},
			Math.min(Math.max(0, Date.parse(share.expiresAt) - Date.now()), 2_147_483_647)
		)
		return () => window.clearTimeout(timeout)
	}, [share])

	useEffect(() => {
		if (!operation) return
		let active = true
		const load = operations.current[operation]
		pending.current ??= Promise.resolve().then(() => load?.() ?? null)
		void pending.current
			.then(result => {
				if (!active) return
				if (!result || !(Date.parse(result.expiresAt) > Date.now())) {
					setUnavailable(true)
					return
				}
				const routedUrl = mode === "qr" ? result.buyerQrUrl : result.buyerUrl
				const url =
					routedUrl &&
					publicBuyerInvoiceUrl(routedUrl, window.location.origin, env.NEXT_PUBLIC_APP_URL)
				if (!url) throw new Error(`The ${shareLabel} could not be verified.`)
				setUnavailable(false)
				setShare({ url, invoiceNo: result.invoiceNo, expiresAt: result.expiresAt })
			})
			.catch(failure => {
				if (!active) return
				setError(getApiErrorMessage(failure, `The ${shareLabel} could not be loaded. Try again.`))
			})
			.finally(() => {
				if (!active) return
				pending.current = null
				setOperation(null)
			})
		return () => {
			active = false
		}
	}, [mode, operation, shareLabel])

	return (
		<section className="space-y-3 rounded-md border p-3 text-sm" aria-label={title}>
			<h3 className="font-semibold">{title}</h3>
			{share ? (
				<>
					{mode === "qr" ? (
						<div className="bg-muted/50 flex justify-center rounded-md border p-3">
							<QRCodeSVG
								value={share.url}
								size={176}
								level="M"
								bgColor="#fff"
								fgColor="#000"
								marginSize={4}
								className="aspect-square h-auto w-full max-w-44 rounded-sm bg-white"
								role="img"
								aria-label={`Buyer QR code for invoice ${share.invoiceNo}`}
							/>
						</div>
					) : (
						<div className="flex flex-col gap-2 sm:flex-row">
							<Input
								aria-label="Buyer link URL"
								className="bg-muted/35 min-w-0 flex-1"
								readOnly
								value={share.url}
								onFocus={event => event.currentTarget.select()}
							/>
							<Button
								type="button"
								variant="outline"
								onClick={() =>
									void copyBuyerLink(share.url).then(success => setCopied(copyMessage(success)))
								}
							>
								<HugeiconsIcon icon={Copy01Icon} aria-hidden="true" />
								Copy link
							</Button>
						</div>
					)}
					{buyerLinkExpires(share.expiresAt) ? (
						<p className="text-muted-foreground text-xs">
							Expires{" "}
							<time dateTime={share.expiresAt}>
								{new Intl.DateTimeFormat("en-PH", {
									timeZone: "Asia/Manila",
									dateStyle: "medium",
									timeStyle: "short",
								}).format(new Date(share.expiresAt))}
							</time>
						</p>
					) : null}
					{copied ? <p role="status">{copied}</p> : null}
				</>
			) : busy ? (
				mode === "qr" ? (
					<div className="bg-muted/50 grid min-h-50 place-items-center rounded-md border p-3">
						<BuyerQrLoading
							label={operation === "create" ? "Creating buyer QR code…" : undefined}
						/>
					</div>
				) : (
					<p role="status" className="text-muted-foreground">
						{operation === "create" ? "Creating buyer link…" : "Loading buyer link…"}
					</p>
				)
			) : (
				<>
					{revealsExistingShare ? null : (
						<p className="text-muted-foreground">
							{mode === "qr"
								? "No active buyer QR code is available."
								: "No active buyer link is available."}
						</p>
					)}
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							setError(null)
							setOperation(revealsExistingShare ? "reveal" : "create")
						}}
					>
						{`${shareAction} ${shareLabel}`}
					</Button>
				</>
			)}
			{error ? (
				<p role="alert" className="text-destructive">
					{error}
				</p>
			) : null}
		</section>
	)
}

type DetectedBarcode = { rawValue?: string }
type BarcodeDetectorLike = {
	detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>
}

function barcodeDetector(): BarcodeDetectorLike | null {
	const Detector = (
		window as Window & {
			BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorLike
		}
	).BarcodeDetector
	if (!Detector) return null
	try {
		return new Detector({ formats: ["qr_code"] })
	} catch {
		return null
	}
}

export function InvoiceQrCode({
	invoiceId,
	label,
	onEnlarge,
	disabled = false,
}: {
	invoiceId: number
	label: string
	onEnlarge: () => void
	disabled?: boolean
}) {
	return (
		<Button
			type="button"
			variant="outline"
			size="icon"
			className="size-12"
			aria-label={`Open buyer QR for ${label}`}
			data-invoice-id={invoiceId}
			title={
				disabled ? "Buyer sharing is available after this invoice is issued." : "Open buyer QR"
			}
			disabled={disabled}
			onClick={onEnlarge}
		>
			<HugeiconsIcon icon={QrCodeIcon} className="size-6" strokeWidth={2} aria-hidden="true" />
		</Button>
	)
}

export function InvoiceStaffQr({ invoiceId, label }: { invoiceId: number; label: string }) {
	const [origin, setOrigin] = useState("")
	useEffect(() => setOrigin(window.location.origin), [])

	if (!origin || !Number.isSafeInteger(invoiceId) || invoiceId <= 0) return null

	return (
		<QRCodeSVG
			value={invoiceQrUrl(origin, invoiceId)}
			size={96}
			level="M"
			marginSize={4}
			bgColor="#fff"
			fgColor="#000"
			role="img"
			aria-label={`Staff QR for invoice ${label}`}
			className="aspect-square h-auto w-full max-w-24 rounded-sm border bg-white"
		/>
	)
}

export function InvoiceQrEnlargeDialog({
	invoiceId,
	label,
	open,
	canShare,
	copyOnReady = false,
	viewOnly = false,
	onOpenChange,
	onReadBuyerLink,
	onCreateBuyerLink,
}: {
	invoiceId: number | null
	label: string
	open: boolean
	canShare: boolean
	copyOnReady?: boolean
	viewOnly?: boolean
	onOpenChange: (open: boolean) => void
	onReadBuyerLink?: (
		invoiceId: number,
		isViewingInvoice: () => boolean
	) => Promise<BuyerShareLink | null>
	onCreateBuyerLink: (invoiceId: number) => Promise<BuyerShareLink>
}) {
	const titleRef = useRef<HTMLHeadingElement>(null)
	const cache = useRef(new Map<number, BuyerInvoiceLink>())
	const requests = useRef(new Map<string, Promise<BuyerInvoiceLink | null>>())
	const shareOperations = useRef({ read: onReadBuyerLink, create: onCreateBuyerLink })
	shareOperations.current = { read: onReadBuyerLink, create: onCreateBuyerLink }
	const current = useRef({ invoiceId, open, canShare, viewOnly })
	current.current = { invoiceId, open, canShare, viewOnly }
	const mounted = useRef(false)
	const [link, setLink] = useState<BuyerInvoiceLink | null>(null)
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [copied, setCopied] = useState<string | null>(null)
	const [expired, setExpired] = useState(false)
	const [unavailable, setUnavailable] = useState(false)
	const [attempt, setAttempt] = useState(0)
	useEffect(() => {
		mounted.current = true
		return () => {
			mounted.current = false
		}
	}, [])
	useEffect(() => {
		if (!open || invoiceId === null) return
		setError(null)
		setCopied(null)
		setExpired(false)
		setUnavailable(false)
		if (!canShare || !Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
			setLink(null)
			setLoading(false)
			setError("Buyer sharing is available only for confirmed issued invoices.")
			return
		}
		const requestedId = invoiceId
		const requestKey = `${requestedId}:${viewOnly}`
		let active = true
		const isViewingInvoice = () =>
			mounted.current &&
			current.current.open &&
			current.current.canShare &&
			current.current.viewOnly === viewOnly &&
			current.current.invoiceId === requestedId
		const isCurrent = () => active && isViewingInvoice()
		const saved = cache.current.get(requestedId)
		let request = requests.current.get(requestKey)
		if (saved && Date.parse(saved.expiresAt) > Date.now()) request = Promise.resolve(saved)
		else if (!request) {
			request = Promise.resolve()
				.then(async () => {
					if (!isViewingInvoice()) return null
					const existing = await shareOperations.current.read?.(requestedId, isViewingInvoice)
					if (!isViewingInvoice()) return null
					return existing ?? (viewOnly ? null : shareOperations.current.create(requestedId))
				})
				.then(result => {
					if (!result || !mounted.current) return null
					const origin = window.location.origin
					const buyerUrl = publicBuyerInvoiceUrl(result.buyerUrl, origin, env.NEXT_PUBLIC_APP_URL)
					const buyerQrUrl =
						result.buyerQrUrl === undefined
							? buyerUrl
							: publicBuyerInvoiceUrl(result.buyerQrUrl, origin, env.NEXT_PUBLIC_APP_URL)
					if (
						!buyerUrl ||
						!buyerQrUrl ||
						!result.invoiceNo?.trim() ||
						!(Date.parse(result.expiresAt) > Date.now())
					)
						throw new Error("The buyer link could not be verified. Try again.")
					const confirmed = { ...result, invoiceId: requestedId, buyerUrl, buyerQrUrl }
					cache.current.set(requestedId, confirmed)
					return confirmed
				})
				.finally(() => requests.current.delete(requestKey))
			requests.current.set(requestKey, request)
		}
		setLink(saved && Date.parse(saved.expiresAt) > Date.now() ? saved : null)
		setLoading(true)
		void request.then(
			confirmed => {
				if (!isCurrent()) return
				setLink(confirmed)
				setLoading(false)
				if (!confirmed && viewOnly) setUnavailable(true)
				else if (!confirmed) setError("The buyer link could not be loaded. Try again.")
				else if (copyOnReady)
					void copyBuyerLink(confirmed.buyerUrl).then(success => {
						if (isCurrent()) setCopied(copyMessage(success))
					})
			},
			failure => {
				if (!isCurrent()) return
				setLoading(false)
				setError(getApiErrorMessage(failure, "The buyer link could not be loaded. Try again."))
			}
		)
		return () => {
			active = false
		}
	}, [open, invoiceId, canShare, copyOnReady, viewOnly, attempt])
	useEffect(() => {
		if (!open || !link || link.invoiceId !== invoiceId) return
		const remaining = Date.parse(link.expiresAt) - Date.now()
		if (remaining <= 0) {
			setExpired(true)
			return
		}
		const timeout = window.setTimeout(
			() => setExpired(Date.parse(link.expiresAt) <= Date.now()),
			Math.min(remaining, 2_147_483_647)
		)
		return () => window.clearTimeout(timeout)
	}, [open, invoiceId, link])
	const activeLink =
		canShare && link?.invoiceId === invoiceId && !expired && Date.parse(link.expiresAt) > Date.now()
			? link
			: null
	const showLoading =
		open &&
		!activeLink &&
		(loading || (canShare && invoiceId !== null && !error && !unavailable && !expired))
	const canRetry = canShare && !loading && (error || (expired && !viewOnly))
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent initialFocus={titleRef} className="bg-popover gap-0 p-0 sm:max-w-[30rem]">
				<DialogHeader className="gap-1 px-5 pt-5 pr-12 sm:px-6 sm:pr-12">
					<DialogTitle ref={titleRef} tabIndex={-1} className="text-lg font-semibold outline-none">
						{viewOnly ? "Buyer QR code" : "Share invoice"}
					</DialogTitle>
					<DialogDescription className="first-letter:uppercase">{label}</DialogDescription>
				</DialogHeader>
				<div className="space-y-4 px-5 py-5 sm:px-6">
					{showLoading || activeLink ? (
						<div className="bg-muted/30 grid min-h-60 place-items-center rounded-xl border p-4">
							{activeLink ? (
								<QRCodeSVG
									value={activeLink.buyerQrUrl}
									size={208}
									level="M"
									bgColor="#fff"
									fgColor="#000"
									marginSize={4}
									role="img"
									aria-label={`Buyer QR code for invoice ${activeLink.invoiceNo}`}
									className="aspect-square h-auto w-full max-w-52 rounded-md bg-white motion-safe:animate-[page-shell-enter_var(--motion-panel)_var(--motion-ease)]"
								/>
							) : (
								<BuyerQrLoading
									label={viewOnly ? "Loading buyer QR code…" : "Preparing buyer link…"}
								/>
							)}
						</div>
					) : null}
					{activeLink ? (
						<>
							<p className="text-muted-foreground text-sm">
								Buyers can scan or use the link to download the PDF without seller sign-in.
								{buyerLinkExpires(activeLink.expiresAt) ? null : " The link and QR do not expire."}
							</p>
							<div className="space-y-2">
								<label className="text-sm font-medium" htmlFor="buyer-invoice-share-link">
									Buyer link
								</label>
								{copied ? (
									<p role="status" className="text-muted-foreground text-xs">
										{copied}
									</p>
								) : null}
								<textarea
									id="buyer-invoice-share-link"
									readOnly
									value={activeLink.buyerUrl}
									rows={1}
									wrap="off"
									className="bg-muted/35 border-input focus-visible:outline-ring block w-full resize-none truncate rounded-lg border px-3 py-2 text-sm focus-visible:outline-2"
									onFocus={event => event.currentTarget.select()}
									onClick={event => event.currentTarget.select()}
								/>
								{buyerLinkExpires(activeLink.expiresAt) ? (
									<p className="text-muted-foreground text-xs">
										Expires{" "}
										<time dateTime={activeLink.expiresAt}>
											{new Intl.DateTimeFormat("en-PH", {
												timeZone: "Asia/Manila",
												dateStyle: "medium",
												timeStyle: "short",
											}).format(new Date(activeLink.expiresAt))}
										</time>{" "}
										Philippine time.
									</p>
								) : null}
							</div>
						</>
					) : null}
					{error ? (
						<p
							role="alert"
							className="border-destructive/25 bg-destructive/5 rounded-xl border p-4"
						>
							{error}
						</p>
					) : null}
					{unavailable && !loading ? (
						<p role="status" className="bg-muted/30 rounded-xl border p-4">
							No active buyer QR code is available for this invoice.
						</p>
					) : null}
					{expired && !loading ? (
						<p role="status" className="bg-muted/30 rounded-xl border p-4">
							{viewOnly
								? "This buyer QR code has expired."
								: "This buyer link has expired. Create a new link to share this invoice."}
						</p>
					) : null}
				</div>
				<DialogFooter className="bg-transparent px-5 py-4 sm:px-6">
					{activeLink ? (
						<>
							<a
								className="border-border hover:bg-muted focus-visible:outline-ring inline-flex h-10 items-center justify-center gap-1.5 rounded-full border px-4 text-center text-sm font-medium outline-offset-2 focus-visible:outline-2"
								href={activeLink.buyerUrl}
								target="_blank"
								rel="noopener noreferrer"
							>
								Open buyer invoice
								<HugeiconsIcon icon={ArrowUpRight01Icon} className="size-4" aria-hidden="true" />
							</a>
							<Button
								type="button"
								className="h-10 px-4"
								onClick={() => {
									void copyBuyerLink(activeLink.buyerUrl).then(success => {
										if (current.current.open && current.current.invoiceId === activeLink.invoiceId)
											setCopied(copyMessage(success))
									})
								}}
							>
								<HugeiconsIcon icon={Copy01Icon} aria-hidden="true" />
								Copy buyer link
							</Button>
						</>
					) : (
						<>
							<Button
								type="button"
								variant="outline"
								className="h-10 px-4"
								onClick={() => onOpenChange(false)}
							>
								Close
							</Button>
							{canRetry ? (
								<Button
									type="button"
									className="h-10 px-4"
									onClick={() => setAttempt(value => value + 1)}
								>
									{expired ? "Create a new buyer link" : "Retry buyer link"}
								</Button>
							) : null}
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}

export function InvoiceQrScanDialog({
	open,
	onOpenChange,
	onScan,
	onScanBuyerUrl,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
	onScan: (invoiceId: number) => void
	onScanBuyerUrl?: (path: string) => void
}) {
	const videoRef = useRef<HTMLVideoElement>(null)
	const onScanRef = useRef(onScan)
	onScanRef.current = onScan
	const onScanBuyerRef = useRef(onScanBuyerUrl)
	onScanBuyerRef.current = onScanBuyerUrl
	const [error, setError] = useState<string | null>(null)
	const [starting, setStarting] = useState(false)

	useEffect(() => {
		if (!open) return
		let stopped = false
		let stream: MediaStream | null = null
		let frame = 0
		setError(null)
		setStarting(true)
		async function start() {
			if (!navigator.mediaDevices?.getUserMedia) {
				setError("This browser cannot use a camera. Scan the enlarged code with another device.")
				setStarting(false)
				return
			}
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: "environment" },
				})
			} catch (cause) {
				setStarting(false)
				const name = cause instanceof DOMException ? cause.name : ""
				setError(
					name === "NotAllowedError" || name === "PermissionDeniedError"
						? "Camera permission was denied. Allow camera access, then try Scan QR again."
						: "The camera could not be started."
				)
				return
			}
			const video = videoRef.current
			if (stopped || !video) {
				stream.getTracks().forEach(track => track.stop())
				if (!stopped) {
					setStarting(false)
					setError("The camera could not be started.")
				}
				return
			}
			video.srcObject = stream
			try {
				await video.play()
			} catch {
				if (!stopped) {
					setStarting(false)
					setError("The camera could not be started.")
				}
				return
			}
			setStarting(false)
			const detector = barcodeDetector()
			if (!detector) {
				setError(
					"This browser cannot read QR codes from the camera. Enlarge an invoice QR and scan it with another device."
				)
				return
			}
			const tick = async () => {
				if (stopped) return
				try {
					const codes = await detector.detect(video)
					if (stopped) return
					const buyerPath = codes
						.map(code => parseBuyerInvoiceQr(code.rawValue ?? ""))
						.find(path => path !== null)
					if (buyerPath && onScanBuyerRef.current) {
						onScanBuyerRef.current(buyerPath)
						return
					}
					const invoiceId = codes
						.map(code => parseInvoiceQr(code.rawValue ?? ""))
						.find(id => id !== null)
					if (invoiceId) {
						onScanRef.current(invoiceId)
						return
					}
					if (codes.length) setError("That QR code is not a sales invoice link.")
				} catch {
					if (!stopped) setError("The camera could not read a QR code.")
				}
				frame = window.requestAnimationFrame(() => void tick())
			}
			void tick()
		}
		void start()
		return () => {
			stopped = true
			window.cancelAnimationFrame(frame)
			stream?.getTracks().forEach(track => track.stop())
			if (videoRef.current) videoRef.current.srcObject = null
		}
	}, [open])

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Scan invoice QR</DialogTitle>
					<DialogDescription>
						Point the camera at an invoice QR code. A matching code opens that invoice.
					</DialogDescription>
				</DialogHeader>
				<video
					ref={videoRef}
					className="bg-muted aspect-square w-full rounded-md border"
					aria-label="Camera preview for scanning an invoice QR code"
					muted
					playsInline
				/>
				{starting ? <p className="text-muted-foreground text-sm">Starting the camera…</p> : null}
				{error ? (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				) : null}
				<DialogFooter>
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
