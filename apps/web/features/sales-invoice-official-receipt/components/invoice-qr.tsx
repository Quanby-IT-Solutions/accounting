"use client"

import { useEffect, useRef, useState } from "react"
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
import { env } from "@/env"

import { invoiceQrUrl, parseInvoiceQr } from "../lib/invoice-qr-link"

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
}: {
	invoiceId: number
	label: string
	onEnlarge: () => void
}) {
	const [value, setValue] = useState<string | null>(null)
	useEffect(() => {
		setValue(invoiceQrUrl(window.location.origin, invoiceId, env.NEXT_PUBLIC_APP_URL))
	}, [invoiceId])
	return (
		<Button
			type="button"
			variant="outline"
			size="icon"
			className="size-12"
			aria-label={`QR code for ${label}. Enlarge it to scan, or open the invoice.`}
			onClick={onEnlarge}
		>
			{value ? (
				<QRCodeSVG
					value={value}
					size={36}
					level="M"
					bgColor="var(--background)"
					fgColor="var(--foreground)"
					aria-hidden="true"
				/>
			) : (
				<span className="bg-muted size-9 rounded-sm" aria-hidden="true" />
			)}
		</Button>
	)
}

export function InvoiceQrEnlargeDialog({
	invoiceId,
	label,
	open,
	onOpenChange,
	onOpenInvoice,
}: {
	invoiceId: number | null
	label: string
	open: boolean
	onOpenChange: (open: boolean) => void
	onOpenInvoice: () => void
}) {
	const [value, setValue] = useState("")
	useEffect(() => {
		setValue(
			invoiceId === null
				? ""
				: invoiceQrUrl(window.location.origin, invoiceId, env.NEXT_PUBLIC_APP_URL)
		)
	}, [invoiceId])
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Invoice QR</DialogTitle>
					<DialogDescription>
						Scan {label} from this screen. The code opens this invoice for someone who can view it.
					</DialogDescription>
				</DialogHeader>
				{open && !value ? (
					<p className="text-muted-foreground text-sm">Preparing the QR code…</p>
				) : null}
				{value ? (
					<div className="bg-background text-foreground flex justify-center rounded-md border p-4">
						<QRCodeSVG
							value={value}
							size={220}
							level="M"
							bgColor="var(--background)"
							fgColor="var(--foreground)"
							role="img"
							aria-label={`Large QR code for ${label}`}
						/>
					</div>
				) : null}
				<DialogFooter>
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
					<Button type="button" onClick={onOpenInvoice}>
						Open invoice
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}

export function InvoiceQrScanDialog({
	open,
	onOpenChange,
	onScan,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
	onScan: (invoiceId: number) => void
}) {
	const videoRef = useRef<HTMLVideoElement>(null)
	const onScanRef = useRef(onScan)
	onScanRef.current = onScan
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
