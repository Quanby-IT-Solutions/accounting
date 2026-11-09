export type CameraFrame = { data: Uint8ClampedArray; width: number; height: number }
export type CameraFrameAssessment = {
	signature: Uint8Array
	usable: boolean
	message: string
}
export type LiveCameraStatus = {
	phase: "waiting" | "steady" | "reading" | "retrying" | "paused"
	message: string
}

/** A small local image check, not document recognition or a guarantee of sharp text. */
export function assessCameraFrame({ data, width, height }: CameraFrame): CameraFrameAssessment {
	const pixels = width * height
	if (width < 2 || height < 2 || data.length < pixels * 4)
		return { signature: new Uint8Array(), usable: false, message: "Waiting for the camera…" }
	const gray = new Uint8Array(pixels)
	let sum = 0
	let squared = 0
	let edges = 0
	for (let index = 0; index < pixels; index++) {
		const value = Math.round(
			data[index * 4]! * 0.299 + data[index * 4 + 1]! * 0.587 + data[index * 4 + 2]! * 0.114
		)
		gray[index] = value
		sum += value
		squared += value * value
		if (index % width && Math.abs(value - gray[index - 1]!) > 24) edges++
	}
	const brightness = sum / pixels
	const contrast = Math.sqrt(Math.max(0, squared / pixels - brightness * brightness))
	const signature = new Uint8Array(192)
	for (let index = 0; index < signature.length; index++)
		signature[index] =
			gray[Math.min(pixels - 1, Math.floor(((index + 0.5) * pixels) / signature.length))]!
	const usable = brightness > 25 && brightness < 253 && contrast > 14 && edges / pixels > 0.018
	return {
		signature,
		usable,
		message:
			brightness <= 25
				? "Add light so the invoice text is visible."
				: brightness >= 253
					? "Reduce glare and keep the full invoice visible."
					: "Point at the full invoice and bring the text into focus.",
	}
}

export function cameraFrameDifference(left: Uint8Array, right: Uint8Array) {
	if (!left.length || left.length !== right.length) return Infinity
	let difference = 0
	for (let index = 0; index < left.length; index++)
		difference += Math.abs(left[index]! - right[index]!)
	return difference / left.length
}

export function cameraCaptureSize(width: number, height: number, attempt = 0) {
	const longestEdge = attempt ? 2048 : 1440
	const scale = Math.min(1, longestEdge / Math.max(width, height))
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
	}
}

export function createCameraFrameSampler(video: HTMLVideoElement) {
	const canvas = document.createElement("canvas")
	const context = canvas.getContext("2d", { willReadFrequently: true })
	if (!context) throw new Error("Could not read camera frames. Upload a photo instead.")
	return (): CameraFrame | null => {
		if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null
		const scale = Math.min(1, 160 / Math.max(video.videoWidth, video.videoHeight))
		canvas.width = Math.max(2, Math.round(video.videoWidth * scale))
		canvas.height = Math.max(2, Math.round(video.videoHeight * scale))
		context.drawImage(video, 0, 0, canvas.width, canvas.height)
		return context.getImageData(0, 0, canvas.width, canvas.height)
	}
}

export async function captureCameraFrame(video: HTMLVideoElement, attempt = 0): Promise<File> {
	if (video.readyState < 2 || !video.videoWidth || !video.videoHeight)
		throw new Error("The camera is still starting. Please wait a moment.")
	const canvas = document.createElement("canvas")
	const size = cameraCaptureSize(video.videoWidth, video.videoHeight, attempt)
	canvas.width = size.width
	canvas.height = size.height
	const context = canvas.getContext("2d")
	if (!context) throw new Error("Could not capture this image. Upload a photo instead.")
	context.drawImage(video, 0, 0, canvas.width, canvas.height)
	const blob = await new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			value =>
				value
					? resolve(value)
					: reject(new Error("Could not capture this image. Please try again.")),
			"image/jpeg",
			0.88
		)
	)
	return new File([blob], `invoice-camera-${Date.now()}.jpg`, { type: "image/jpeg" })
}

type ScannerOptions<Result> = {
	sample: () => CameraFrame | null
	capture: (attempt: number) => Promise<File>
	recognize: (file: File, signal: AbortSignal) => Promise<Result>
	/** Return true to finish, false to wait for a clearer frame. */
	onResult: (result: Result, file: File, elapsedMs: number) => boolean
	onError: (error: unknown, willRetry: boolean) => void
	onStatus: (status: LiveCameraStatus) => void
	now?: () => number
	schedule?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>
	cancel?: (timer: ReturnType<typeof setTimeout>) => void
	requestTimeoutMs?: number
}

/** Serial requests with local stability checks; no camera frame leaves the browser before capture. */
export function startLiveCameraScanner<Result>(options: ScannerOptions<Result>) {
	const schedule = options.schedule ?? ((callback, delay) => setTimeout(callback, delay))
	const cancel = options.cancel ?? (timer => clearTimeout(timer))
	const now = options.now ?? (() => performance.now())
	let active = true
	let timer: ReturnType<typeof setTimeout> | undefined
	let requestTimer: ReturnType<typeof setTimeout> | undefined
	let request: AbortController | null = null
	let previous: Uint8Array | null = null
	let submitted: Uint8Array | null = null
	let stableFrames = 0
	let attempts = 0
	let failures = 0
	const stop = () => {
		active = false
		if (timer !== undefined) cancel(timer)
		if (requestTimer !== undefined) cancel(requestTimer)
		request?.abort()
		request = null
	}
	const later = (delay = 180) => {
		if (active) timer = schedule(() => void tick(), delay)
	}
	async function tick() {
		if (!active) return
		let timeout: ReturnType<typeof setTimeout> | undefined
		let timedOut = false
		try {
			const frame = options.sample()
			if (!frame) {
				later()
				return
			}
			const assessment = assessCameraFrame(frame)
			if (!assessment.usable) {
				previous = null
				stableFrames = 0
				options.onStatus({ phase: "waiting", message: assessment.message })
				later()
				return
			}
			stableFrames =
				previous && cameraFrameDifference(previous, assessment.signature) < 4.5
					? stableFrames + 1
					: 1
			previous = assessment.signature
			if (stableFrames < 2) {
				options.onStatus({
					phase: "steady",
					message: "Hold steady — the camera captures automatically.",
				})
				later()
				return
			}
			if (submitted && cameraFrameDifference(submitted, assessment.signature) > 9) attempts = 0
			if (
				submitted &&
				cameraFrameDifference(submitted, assessment.signature) <= 9 &&
				attempts >= 2
			) {
				options.onStatus({
					phase: "waiting",
					message: "Move closer or adjust the invoice for another automatic scan.",
				})
				later()
				return
			}
			submitted = assessment.signature
			const started = now()
			const file = await options.capture(attempts++)
			if (!active) return
			const controller = new AbortController()
			request = controller
			timeout = schedule(() => {
				timedOut = true
				controller.abort()
			}, options.requestTimeoutMs ?? 120_000)
			requestTimer = timeout
			options.onStatus({ phase: "reading", message: "Reading the captured invoice…" })
			const result = await options.recognize(file, controller.signal)
			if (!active) return
			if (controller.signal.aborted) throw new Error("Invoice recognition was cancelled.")
			failures = 0
			if (options.onResult(result, file, Math.max(0, now() - started))) {
				stop()
				return
			}
			options.onStatus({ phase: "retrying", message: "Looking for clearer invoice details…" })
			later(800)
		} catch (error) {
			if (!active) return
			const status = error && typeof error === "object" && "status" in error ? error.status : null
			const willRetry = ++failures < 3 && status !== 401 && status !== 403
			options.onError(
				timedOut
					? new Error("Reading this invoice took too long. Try a clear, single-page photo.")
					: error,
				willRetry
			)
			if (!willRetry) {
				options.onStatus({
					phase: "paused",
					message: "Automatic scanning paused. Capture a photo or upload an invoice to try again.",
				})
				stop()
				return
			}
			// A failed request can retry the same image, but never in a tight loop.
			attempts = Math.min(attempts, 1)
			options.onStatus({
				phase: "retrying",
				message: "Recognition is unavailable. Waiting before retrying…",
			})
			later(Math.min(30_000, (status === 429 ? 3000 : 1000) * 2 ** (failures - 1)))
		} finally {
			if (timeout !== undefined) cancel(timeout)
			if (requestTimer === timeout) requestTimer = undefined
			request = null
		}
	}
	later(0)
	return { stop }
}
