"use client"

import { useEffect, useRef, useState } from "react"
import { QrCodeIcon } from "@hugeicons/core-free-icons"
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
	const [share, setShare] = useState<
		(Pick<BuyerShareLink, "invoiceNo" | "expiresAt"> & { url: string }) | null
	>(null)
	const [busy, setBusy] = useState(false)
	const [unavailable, setUnavailable] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [copied, setCopied] = useState<string | null>(null)
	const pending = useRef(false)
	const loadShare = !unavailable && onReveal ? onReveal : onCreate
	const revealsExistingShare = loadShare === onReveal

	useEffect(() => {
		if (!share) return
		const timeout = window.setTimeout(
			() => {
				setShare(null)
				setUnavailable(true)
				setCopied(null)
			},
			Math.max(0, Date.parse(share.expiresAt) - Date.now())
		)
		return () => window.clearTimeout(timeout)
	}, [share])

	async function showShare() {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError(null)
		try {
			const result = await loadShare()
			if (!result || !(Date.parse(result.expiresAt) > Date.now())) {
				setUnavailable(true)
				return
			}
			const routedUrl = mode === "qr" ? result.buyerQrUrl : result.buyerUrl
			const url =
				routedUrl &&
				publicBuyerInvoiceUrl(routedUrl, window.location.origin, env.NEXT_PUBLIC_APP_URL)
			if (!url) throw new Error(`The ${title.toLowerCase()} could not be verified.`)
			setShare({ url, invoiceNo: result.invoiceNo, expiresAt: result.expiresAt })
		} catch (failure) {
			setError(
				getApiErrorMessage(failure, `The ${title.toLowerCase()} could not be loaded. Try again.`)
			)
		} finally {
			pending.current = false
			setBusy(false)
		}
	}

	return (
		<section className="space-y-3 rounded-md border p-3 text-sm" aria-label={title}>
			<h3 className="font-semibold">{title}</h3>
			{share ? (
				<>
					{mode === "qr" ? (
						<div className="flex justify-center rounded-md border bg-white p-2 text-black">
							<QRCodeSVG
								value={share.url}
								size={176}
								level="M"
								bgColor="#fff"
								fgColor="#000"
								marginSize={4}
								role="img"
								aria-label={`Buyer QR code for invoice ${share.invoiceNo}`}
							/>
						</div>
					) : (
						<div className="flex flex-wrap gap-2">
							<Input
								aria-label="Buyer link URL"
								className="min-w-0 flex-1"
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
								Copy link
							</Button>
						</div>
					)}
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
					{copied ? <p role="status">{copied}</p> : null}
				</>
			) : (
				<>
					{revealsExistingShare ? null : (
						<p className="text-muted-foreground">
							A new buyer share creates both a link and a QR code.
						</p>
					)}
					<Button type="button" variant="outline" disabled={busy} onClick={() => void showShare()}>
						{busy
							? "Preparing…"
							: `${revealsExistingShare ? "Show" : "Create new"} ${title.toLowerCase()}`}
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
		const timeout = window.setTimeout(() => setExpired(true), Math.min(remaining, 2_147_483_647))
		return () => window.clearTimeout(timeout)
	}, [open, invoiceId, link])
	const activeLink =
		canShare && link?.invoiceId === invoiceId && !expired && Date.parse(link.expiresAt) > Date.now()
			? link
			: null
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{viewOnly ? "Buyer QR code" : "Share invoice with buyer"}</DialogTitle>
					<DialogDescription>
						Share {label} by QR or link. Buyers can view it and download its PDF without seller
						sign-in. Buyer links expire after 7 days.
					</DialogDescription>
				</DialogHeader>
				{open && loading ? (
					<p role="status" className="text-muted-foreground text-sm">
						{viewOnly ? "Loading the buyer QR code…" : "Preparing the buyer link…"}
					</p>
				) : null}
				{activeLink ? (
					<>
						<div className="flex justify-center rounded-md border bg-white p-4 text-black">
							<QRCodeSVG
								value={activeLink.buyerQrUrl}
								size={220}
								level="M"
								bgColor="#fff"
								fgColor="#000"
								marginSize={4}
								role="img"
								aria-label={`Buyer QR code for invoice ${activeLink.invoiceNo}`}
							/>
						</div>
						<label className="text-sm font-medium" htmlFor="buyer-invoice-share-link">
							Buyer invoice link
						</label>
						<textarea
							id="buyer-invoice-share-link"
							readOnly
							value={activeLink.buyerUrl}
							rows={3}
							className="border-input bg-background w-full rounded-md border p-2 text-sm"
							onFocus={event => event.currentTarget.select()}
							onClick={event => event.currentTarget.select()}
						/>
						<p className="text-muted-foreground text-xs">
							Expires{" "}
							{new Intl.DateTimeFormat("en-PH", {
								timeZone: "Asia/Manila",
								dateStyle: "medium",
								timeStyle: "short",
							}).format(new Date(activeLink.expiresAt))}{" "}
							Philippine time.
						</p>
					</>
				) : null}
				{copied && activeLink ? (
					<p role="status" className="text-sm">
						{copied}
					</p>
				) : null}
				{error ? (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				) : null}
				{unavailable && !loading ? (
					<p role="status" className="text-muted-foreground text-sm">
						No active buyer QR code is available for this invoice.
					</p>
				) : null}
				{expired && !loading ? (
					<p role="status" className="text-sm">
						{viewOnly
							? "This buyer QR code has expired."
							: "This buyer link has expired. Create a new link to share this invoice."}
					</p>
				) : null}
				{canShare && !loading && (error || (expired && !viewOnly)) ? (
					<Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>
						{expired ? "Create a new buyer link" : "Retry buyer link"}
					</Button>
				) : null}
				<DialogFooter>
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
					<Button
						type="button"
						disabled={!activeLink || loading}
						onClick={() => {
							if (!activeLink) return
							const selected = activeLink
							void copyBuyerLink(selected.buyerUrl).then(success => {
								if (current.current.open && current.current.invoiceId === selected.invoiceId)
									setCopied(copyMessage(success))
							})
						}}
					>
						Copy buyer link
					</Button>
					{activeLink ? (
						<a
							className="text-sm underline"
							href={activeLink.buyerUrl}
							target="_blank"
							rel="noreferrer"
						>
							Open buyer invoice
						</a>
					) : null}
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
