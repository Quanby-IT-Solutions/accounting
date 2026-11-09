# Quanby Computerized Accounting System OCR worker

This private Python service runs PaddleOCR on the application's own CPU. The NestJS backend forwards invoice scans to it and converts recognized text and coordinates into reviewable invoice fields. It does not call AWS OCR or upload scans to cloud storage.

## Local setup

Use Python 3.12 on macOS arm64 or Linux. Install dependencies in a virtual environment, separate from the NestJS process:

```sh
cd apps/ocr-worker
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export PADDLEOCR_MODEL_DIR="$PWD/.cache/models"
.venv/bin/python -m worker --download-models
.venv/bin/python -m worker
```

Model provisioning downloads the official PP-OCRv5 mobile detection and recognition weights, selected for CPU response times. Image OCR requires these model files; the local HTTP server can start and extract supported digital PDF text while image models are missing or initializing. The Docker entrypoint prepares missing models automatically before starting its HTTP server. Image recognition uses only local model files. Keep the cache between restarts. For an offline image OCR installation, provision and verify the cache beforehand, then copy the complete model cache to the target machine.

The worker listens on `127.0.0.1:8001` by default. Run one process so the models stay warm and memory usage remains bounded. The backend's default worker URL matches this address.

After installing the worker's Python 3.12 `.venv` and the repository's Node dependencies, restart the local worker from the repository root with:

```sh
node apps/ocr-worker/start-local.mjs
```

This launcher uses the worker's isolated Python environment and `.cache/models`, and reads the existing token from `apps/backend/.env` into the child process without printing it or editing any configuration file. Explicit process environment values take precedence. Stop an existing local worker before starting another on the same port. The launcher does not provision models or alter host security settings.

```sh
curl --fail http://127.0.0.1:8001/ready
```

`/health` indicates the HTTP server is alive. `/ready` returns HTTP 200 only when image-model loading has completed; its `capabilities` distinguish digital PDF text extraction from image OCR. Supported digital PDFs can be processed while image models are initializing or unavailable. Camera images and scanned PDFs require image-model readiness.

## Docker

The root deployment script builds the image, prepares missing models in a persistent volume, and starts the application. Direct `docker compose up -d` also prepares missing models automatically in the worker container. A valid cache skips provisioning. Set a private `PADDLEOCR_TOKEN` of at least 32 characters in the deployment environment before running:

```sh
pnpm docker:build:production
```

To provision the model volume separately after building:

```sh
docker compose build ocr-worker
docker compose run --rm --no-deps ocr-worker python -m worker --download-models
docker compose up -d ocr-worker
```

Use `python -m worker --ensure-models` for an idempotent cache check that provisions only missing models and validates the resulting files. `--download-models` explicitly invokes provisioning even when a cache already exists. Downloads need outbound network access; the HTTP server starts only after model preparation succeeds.

The backend, web and gateway do not wait for worker readiness. Login and other accounting features can start while OCR is downloading, initializing or unavailable. Camera images and scanned PDFs remain unavailable until image models are ready (`/ready` succeeds). A running worker can still process supported digital PDFs while image models are unavailable. For an older worker image reporting a missing model, stop it, run the provisioning command above using the same Compose project, and start the stack again. Preserve the `paddleocr-models` volume.

The non-root container shares a private network with the backend and has no published host port. Never expose it directly to end users. Backend and worker must have the same token. The application endpoint retains the user's existing session authentication.

## Configuration

| Variable                              | Default                    | Purpose                                                                 |
| ------------------------------------- | -------------------------- | ----------------------------------------------------------------------- |
| `PADDLEOCR_MODEL_DIR`                 | `/models`                  | Persistent model cache, containing an `official_models` subdirectory.   |
| `PADDLEOCR_TOKEN`                     | Empty in local development | Shared bearer token. Required, at least 32 characters, in production.   |
| `PADDLEOCR_REQUIRE_TOKEN`             | `false`                    | Enforce production token requirements outside production.               |
| `PADDLEOCR_HOST`                      | `127.0.0.1`                | Bind address; container uses `0.0.0.0` on its private network.          |
| `PADDLEOCR_PORT`                      | `8001`                     | HTTP port.                                                              |
| `PADDLEOCR_CPU_THREADS`               | `4`                        | Paddle CPU threads, from 1 to 16.                                       |
| `PADDLEOCR_DETECTION_MODEL`           | `PP-OCRv5_mobile_det`      | Paddle detection model to provision and serve.                          |
| `PADDLEOCR_RECOGNITION_MODEL`         | `PP-OCRv5_mobile_rec`      | Paddle recognition model to provision and serve.                        |
| `PADDLEOCR_RECOGNITION_BATCH_SIZE`    | `8`                        | Text regions recognized per batch, from 1 to 64.                        |
| `PADDLEOCR_MAX_FILE_BYTES`            | `5242880`                  | Upload limit; application also enforces 5 MB.                           |
| `PADDLEOCR_MAX_PIXELS`                | `32000000`                 | Maximum decoded image size.                                             |
| `PADDLEOCR_MAX_SIDE`                  | `2500`                     | Maximum processed image dimension; larger valid images are resized.     |
| `PADDLEOCR_INFERENCE_TIMEOUT_SECONDS` | `85`                       | Native recognition deadline; must be shorter than the backend deadline. |
| `PADDLEOCR_STARTUP_TIMEOUT_SECONDS`   | `300`                      | Maximum time to load installed model files.                             |

For higher-capacity hardware, operators may choose `PP-OCRv5_server_det` and `PP-OCRv5_server_rec` before provisioning. Use the same model settings during provisioning and serving, and benchmark a representative invoice within the configured deadline. The server pair exceeded the 85-second deadline on the local macOS CPU test; the default mobile pair completed the same synthetic printed invoice in about seven seconds. These names describe Paddle's model sizes, not the device displaying the application.

## Request and result

`POST /recognize` accepts one multipart `file` and `Authorization: Bearer <token>` when configured. Supported formats are JPEG, PNG, single-page TIFF, and unencrypted single-page PDF. The worker validates the actual bytes, rejects multiple pages, and bounds decoded pixels. It processes one scan at a time; another concurrent scan receives HTTP 429 rather than joining a queue.

The response contains `schemaVersion: 1`, the existing pipeline identifier `engine: "paddleocr"`, `extractionMethod: "pdf-text" | "paddleocr"`, processed `width` and `height`, `lines` with text, confidence from 0 to 1 and four-point bounding boxes, and `warnings`. It deliberately leaves invoice meaning and financial validation to the backend and the user's review. Recognized text is not a handwriting classifier or proof of invoice validity.

Digital PDFs with a substantial, visible Unicode text layer use local PDFium extraction instead of rendering and neural recognition. The worker preserves printed words, leading zeroes, blank fields and measured coordinates; it does not infer invoice values. Text-layer fidelity is reported as 0.99 confidence with an explicit review warning, rather than a neural recognition score. Rotated or cropped pages, annotations, sparse/hidden/invalid text, and substantial raster content retain the image OCR path. Small logos are allowed, so any information present only in images still needs review. Native extraction uses the same page-size and upload limits and the same authentication and concurrency controls.

Readable scans use one recognition pass. Empty or weak results can receive up to two local retries with contrast adjustment, bounded enlargement, and alternate orientations, within the same inference deadline. Retry budgeting accounts for the enlarged image's pixel count and observed processing time. The worker selects the strongest result and maps its coordinates back to the reported image dimensions. Backend field extraction groups lines in an upright layout when their boxes provide consistent orientation evidence; API coordinates remain relative to the processed image. Uniform blank pages skip recognition. PDF rendering preserves small print up to 300 DPI within the configured image limits. These fallbacks use the existing detection and recognition models; they do not download additional models.

Files are decoded for the current request and are not retained by this service. Multipart uploads may use the framework's temporary file spool, which is closed after the request. Application access logs are disabled and errors returned to callers do not contain scanned text or native diagnostics. Keep infrastructure logging and temporary storage access private as well.

Image recognition runs in a separate process so a native timeout can terminate it. After a timeout the worker starts a new model process and image OCR returns unavailable until that process becomes ready again. Supported digital PDF text extraction remains available. Check model cache permissions, memory and CPU capacity when image readiness fails.

On a Windows host, use Python 3.12 in an isolated virtual environment and an approved native runtime. An error such as `DLL load failed while importing tzconversion: An Application Control policy has blocked this file` is an operating-system policy denial during dependency import, before model provisioning; it is not evidence that a model is ready. Have the runtime approved through the host's normal administration process, or run the worker on an approved host. Do not disable Application Control. Digital PDF text extraction can remain available while image OCR is blocked.

## Verification

```sh
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pytest tests
```

These tests verify upload validation, PDF/TIFF page handling, image limits, authentication, concurrency, error handling and raw-result formatting without downloading models. Verify actual recognition separately using a synthetic invoice and the installed model cache. Printed text and handwriting vary with image quality; all extracted amounts, identifiers and line items require review before applying them to a form.

## Tracing a scan that times out

The browser creates an authenticated scan at `/api/v1/ocr/uploads`, streams its
bytes through the `/ocr` Socket.IO namespace on the existing `/socket.io` route,
then requests recognition. The fast path uses two HTTP requests and bounded
12 KiB binary frames, with four acknowledgements in flight. It avoids a separate
HTTP request and session lookup for every small piece of the image.

If a browser or proxy blocks WebSockets, the same upload safely falls back to
3 KiB parts encoded as base64 in JSON bodies of 4,107 bytes or smaller. Both paths
use the same memory buffer, ownership checks, SHA-256 verification and OCR
pipeline. The original selected file is transferred unchanged. Camera frames
use JPEG encoding at the worker's useful resolution to reduce transfer time.
The 5 MB limit applies to both paths. The camera remains full screen while a
single scanning flow shows progress and then presents the recognized data.

Upload sessions belong to the authenticated user, login session, and verified
company workspace. They expire after five minutes and use bounded backend
memory (32 MiB total, 32 uploads, two per owner). They do not create accounting
records or retain files in cloud storage. Cancelling cleans up an unfinished
upload; expired uploads are also cleared. A backend restart discards unfinished
uploads, so start a fresh scan after a restart. This memory store assumes the
current single backend instance; multiple replicas would require shared state
or consistent routing for all requests belonging to an upload.

From the deployed Compose project directory, follow all three request stages:

```sh
docker compose logs --tail=150 --timestamps -f web backend ocr-worker
```

The process response returns `X-OCR-Request-Id`, using the upload ID unless a
valid correlation ID was supplied. That same ID is forwarded through NestJS to
the worker. Backend logs identify worker response and parsing; worker logs identify upload,
decode, inference, timeout, and cancellation. These diagnostics omit filenames,
recognized text, extracted invoice values, cookies, and authentication tokens.
The legacy multipart `/api/ocr/source-document` handler remains available for
older clients and logs a random scan ID immediately, with session verification,
upload, and backend stages. A legacy web `start` record followed by no backend
start narrows its delay to a stage before worker recognition.

The default deadlines remain 85 seconds for native inference, 90 seconds for the
backend worker request, and 120 seconds for the complete scan in the browser.
The legacy multipart web handler has a 110-second budget including session
verification and upload parsing. Closing or replacing a scan aborts its upstream requests; the
worker drains cancelled native work before accepting another image and reloads
its models when required. `/ready` can temporarily return 503 during that reload.
Automatic camera scanning pauses after permanent upload errors or a full timeout.

Check worker readiness and container pressure separately:

```sh
docker compose ps
docker stats --no-stream
docker compose exec -T ocr-worker python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8001/ready', timeout=10).read().decode())"
```

A ready worker confirms model availability, rather than successful delivery of a
particular scan. If application containers were replaced while a gateway still
uses startup-resolved upstream addresses, validate and reload that gateway:

```sh
docker compose exec -T gateway nginx -t && docker compose exec -T gateway nginx -s reload
```

The tracked gateway configuration uses Docker DNS resolution for replacement
application containers. Check the running configuration and bind mount when a
VM still has older routing loaded. Rebuild/recreate the affected application
services to deploy code changes; pulling Git commits alone does not update the
running images. Preserve the existing model and accounting data volumes.
