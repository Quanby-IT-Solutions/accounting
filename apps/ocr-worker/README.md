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

Model provisioning downloads the official PP-OCRv5 mobile detection and recognition weights, selected for CPU response times. The local Python serving command requires those files to be installed first; the Docker entrypoint prepares missing models automatically before starting the HTTP server. Recognition uses only the local files. Keep the cache between restarts. For an offline installation, provision and verify the cache beforehand, then copy the complete model cache to the target machine.

The worker listens on `127.0.0.1:8001` by default. Run one process so the models stay warm and memory usage remains bounded. The backend's default worker URL matches this address.

```sh
curl --fail http://127.0.0.1:8001/ready
```

`/health` indicates the HTTP server is alive. `/ready` returns HTTP 200 only when model loading has completed. Scanning remains unavailable until readiness succeeds.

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

The backend, web and gateway do not wait for worker readiness. Login and other accounting features can start while OCR is downloading, initializing or unavailable. Scanning remains unavailable until `/ready` succeeds. For an older worker image reporting a missing model, stop it, run the provisioning command above using the same Compose project, and start the stack again. Preserve the `paddleocr-models` volume.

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

`POST /recognize` accepts one multipart `file` and `Authorization: Bearer <token>` when configured. Supported formats are JPEG, PNG, single-page TIFF, and unencrypted single-page PDF. The worker validates the actual bytes, rejects multiple pages, bounds decoded pixels, and renders PDF pages locally. It processes one scan at a time; another concurrent scan receives HTTP 429 rather than joining a queue.

The response contains `schemaVersion: 1`, `engine: "paddleocr"`, processed `width` and `height`, `lines` with text, confidence from 0 to 1 and four-point bounding boxes, and `warnings`. It deliberately leaves invoice meaning and financial validation to the backend and the user's review. Recognized text is not a handwriting classifier or proof of invoice validity.

Readable scans use one recognition pass. Empty or weak results can receive up to two local retries with contrast adjustment, bounded enlargement, and alternate orientations, within the same inference deadline. Retry budgeting accounts for the enlarged image's pixel count and observed processing time. The worker selects the strongest result and maps its coordinates back to the reported image dimensions. Backend field extraction groups lines in an upright layout when their boxes provide consistent orientation evidence; API coordinates remain relative to the processed image. Uniform blank pages skip recognition. PDF rendering preserves small print up to 300 DPI within the configured image limits. These fallbacks use the existing detection and recognition models; they do not download additional models.

Files are decoded for the current request and are not retained by this service. Multipart uploads may use the framework's temporary file spool, which is closed after the request. Application access logs are disabled and errors returned to callers do not contain scanned text or native diagnostics. Keep infrastructure logging and temporary storage access private as well.

Recognition runs in a separate process so a native timeout can terminate it. After a timeout the worker starts a new model process and returns unavailable until it becomes ready again. Check model cache permissions, memory and CPU capacity when readiness fails.

## Verification

```sh
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pytest tests
```

These tests verify upload validation, PDF/TIFF page handling, image limits, authentication, concurrency, error handling and raw-result formatting without downloading models. Verify actual recognition separately using a synthetic invoice and the installed model cache. Printed text and handwriting vary with image quality; all extracted amounts, identifiers and line items require review before applying them to a form.
