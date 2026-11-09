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
		if (
			(index % width && Math.abs(value - gray[index - 1]!) > 16) ||
			(index >= width && Math.abs(value - gray[index - width]!) > 16)
		)
			edges++
	}
	const brightness = sum / pixels
	const contrast = Math.sqrt(Math.max(0, squared / pixels - brightness * brightness))
	const signature = new Uint8Array(192)
	for (let index = 0; index < signature.length; index++)
		signature[index] =
			gray[Math.min(pixels - 1, Math.floor(((index + 0.5) * pixels) / signature.length))]!
	// Sparse handwriting on white paper has few edges and can be almost white on
	// average. This gate rejects flat/dark frames, not lightly printed invoices.
	const usable = brightness > 25 && contrast >= 4 && edges / pixels >= 0.001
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

export function cameraCaptureSize(width: number, height: number, _attempt = 0) {
	if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
		throw new Error("The camera frame is unavailable. Wait for the preview or upload a photo.")
	// Match the recognition worker's useful image limit on the first capture too.
	const longestEdge = 2500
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
		const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight))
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
	const context = canvas.getContext("2d")
	if (!context) throw new Error("Could not capture this image. Upload a photo instead.")
	const deadline = Date.now() + 10_000
	const encode = (quality: number) =>
		new Promise<Blob>((resolve, reject) => {
			const timeout = setTimeout(
				() => reject(new Error("Capturing the photo took too long. Try again or upload a photo.")),
				Math.max(1, deadline - Date.now())
			)
			try {
				canvas.toBlob(
					value => {
						clearTimeout(timeout)
						if (value?.size) resolve(value)
						else reject(new Error("Could not capture this image. Please try again."))
					},
					"image/jpeg",
					quality
				)
			} catch (error) {
				clearTimeout(timeout)
				reject(error)
			}
		})
	// Keep the worker's useful pixel detail while avoiding near-lossless JPEG
	// camera noise that adds transfer time without clearer text. Spatial detail
	// is reduced only if full-resolution encodings still exceed the 5 MB limit.
	for (const [scale, quality] of [
		[1, 0.9],
		[1, 0.85],
		[0.8, 0.9],
		[0.64, 0.85],
	] as const) {
		canvas.width = Math.max(1, Math.round(size.width * scale))
		canvas.height = Math.max(1, Math.round(size.height * scale))
		context.imageSmoothingEnabled = true
		context.imageSmoothingQuality = "high"
		context.drawImage(video, 0, 0, canvas.width, canvas.height)
		const blob = await encode(quality)
		if (blob.size > 5 * 1024 * 1024) continue
		const mime = blob.type || "image/jpeg"
		if (mime !== "image/jpeg" && mime !== "image/png")
			throw new Error(
				"This browser could not capture a supported photo. Upload a JPEG or PNG instead."
			)
		return new File(
			[blob],
			`invoice-camera-${Date.now()}.${mime === "image/png" ? "png" : "jpg"}`,
			{ type: mime }
		)
	}
	throw new Error("The camera image exceeds 5 MB. Capture one page or upload a smaller photo.")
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
	let unreadableResults = 0
	let waitingSince = now()
	let cancelPending: (() => void) | null = null
	const stop = () => {
		active = false
		if (timer !== undefined) cancel(timer)
		if (requestTimer !== undefined) cancel(requestTimer)
		request?.abort()
		cancelPending?.()
		cancelPending = null
		request = null
	}
	const later = (delay = 180) => {
		if (active) timer = schedule(() => void tick(), delay)
	}
	async function tick() {
		if (!active) return
		let timeout: ReturnType<typeof setTimeout> | undefined
		let timedOut: "capture" | "recognition" | null = null
		try {
			if (now() - waitingSince >= 20_000) {
				options.onStatus({
					phase: "paused",
					message:
						"Automatic capture could not find a steady, readable invoice. Capture a photo manually or upload a clear photo.",
				})
				stop()
				return
			}
			const frame = options.sample()
			if (!frame) {
				options.onStatus({
					phase: "waiting",
					message: "Waiting for the camera preview. You can capture manually once it is ready.",
				})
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
					phase: "paused",
					message:
						"Complete invoice details were not found in two automatic reads. Capture a sharp photo manually or upload the invoice.",
				})
				stop()
				return
			}
			submitted = assessment.signature
			const started = now()
			const file = await Promise.race([
				options.capture(attempts++),
				new Promise<never>((_resolve, reject) => {
					cancelPending = () => reject(new Error("Camera scanning stopped."))
					timeout = schedule(() => {
						timedOut = "capture"
						reject(
							new Error(
								"Capturing the photo took too long. Try a manual photo or upload the invoice."
							)
						)
					}, 10_000)
					requestTimer = timeout
				}),
			])
			if (timeout !== undefined) cancel(timeout)
			timeout = undefined
			requestTimer = undefined
			cancelPending = null
			if (!active) return
			const controller = new AbortController()
			request = controller
			options.onStatus({ phase: "reading", message: "Reading the captured invoice…" })
			const result = await Promise.race([
				options.recognize(file, controller.signal),
				new Promise<never>((_resolve, reject) => {
					cancelPending = () => reject(new Error("Camera scanning stopped."))
					timeout = schedule(() => {
						timedOut = "recognition"
						controller.abort()
						reject(new Error("Reading this invoice took too long. Try a clear, single-page photo."))
					}, options.requestTimeoutMs ?? 120_000)
					requestTimer = timeout
				}),
			])
			cancelPending = null
			if (!active) return
			if (controller.signal.aborted) throw new Error("Invoice recognition was cancelled.")
			failures = 0
			if (options.onResult(result, file, Math.max(0, now() - started))) {
				stop()
				return
			}
			if (++unreadableResults >= 4) {
				options.onStatus({
					phase: "paused",
					message:
						"Automatic reads did not find complete invoice details. Capture a sharp photo manually or upload the invoice.",
				})
				stop()
				return
			}
			waitingSince = now()
			options.onStatus({
				phase: "retrying",
				message:
					"Still looking for complete invoice details. Trying one more steady capture; you can also capture manually.",
			})
			later(800)
		} catch (error) {
			if (!active) return
			const status = error && typeof error === "object" && "status" in error ? error.status : null
			// Repeating permanent upload failures or a full timeout only adds load.
			const transient = status === null || status === 429 || status === 502 || status === 503
			const willRetry = ++failures < 3 && timedOut === null && transient
			const failure =
				timedOut === "capture"
					? new Error(
							"Capturing the photo took too long. Try a manual photo or upload the invoice."
						)
					: timedOut === "recognition"
						? new Error("Reading this invoice took too long. Try a clear, single-page photo.")
						: error
			const failureMessage =
				failure && typeof failure === "object" && "message" in failure
					? String(failure.message)
					: "The invoice could not be read."
			options.onError(failure, willRetry)
			if (!willRetry) {
				options.onStatus({
					phase: "paused",
					message: `${failureMessage} Automatic scanning paused; capture manually or upload an invoice to try again.`,
				})
				stop()
				return
			}
			// A failed request can retry the same image, but never in a tight loop.
			attempts = Math.min(attempts, 1)
			waitingSince = now()
			options.onStatus({
				phase: "retrying",
				message: `${failureMessage} Retrying shortly; you can capture manually instead.`,
			})
			later(Math.min(30_000, (status === 429 ? 3000 : 1000) * 2 ** (failures - 1)))
		} finally {
			if (timeout !== undefined) cancel(timeout)
			if (requestTimer === timeout) requestTimer = undefined
			cancelPending = null
			request = null
		}
	}
	later(0)
	return { stop }
}
