# Self-hosted invoice recognition

QAccounting uses PaddleOCR on a private worker called by the NestJS backend. The existing invoice and purchase-invoice scanner sends one file to the authenticated application endpoint, displays the extracted fields and line items for review, and fills the form only when the user applies the result. Scanning does not save or post a transaction.

Recognition does not call Textract or upload images to S3. Purchase-invoice attachment storage is a separate feature and continues to use the application's configured storage service.

## Local development

Use the Python version and installation instructions in [the OCR worker README](../apps/ocr-worker/README.md). Install dependencies into an isolated virtual environment, then start the worker on `127.0.0.1:8001` before scanning an invoice. The backend's default `PADDLEOCR_URL` points to that address.

Run the model provisioning command from the worker README before starting the service. Provisioning downloads the configured recognition models; serving uses only those installed models. Keep the model cache between restarts, and prepare it before placing the worker in an offline environment.

Backend configuration:

| Variable               | Purpose                                                                                                                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PADDLEOCR_URL`        | Private worker base URL; defaults to `http://127.0.0.1:8001`.                                                                                                                |
| `PADDLEOCR_TOKEN`      | Shared authentication token for backend-to-worker requests. Required in production; keep it out of client-side configuration.                                                |
| `PADDLEOCR_TIMEOUT_MS` | Maximum backend recognition time; defaults to 90 seconds. The web proxy allows 110 seconds and the browser allows 120 seconds so backend errors can reach the review dialog. |

## Docker deployment

Set the same `PADDLEOCR_TOKEN` for the backend and worker. Build the three application services using the existing deployment command:

```sh
pnpm docker:build:production
```

The build script builds the worker, provisions its models, and builds the backend and web images before starting the services. Compose connects the backend to the private worker, retains its model cache in a volume, and waits for worker readiness. The worker has no published host port. Check readiness and logs before opening the scanner:

```sh
docker compose ps
docker compose logs --tail=100 ocr-worker
```

Do not publish the worker directly to the internet. Users access recognition through the authenticated NestJS endpoint. The worker token belongs in the deployment environment or secret store.

## Supported scans and review

- JPEG, PNG, single-page TIFF, and single-page PDF, up to 5 MB.
- Printed text and supported handwritten text are processed by the configured PaddleOCR model. Actual handwriting, camera angle, lighting, and scan quality affect recognition.
- Extracted invoice fields use document labels and positions. Missing or ambiguous values remain available for manual review; the system does not invent a customer TIN, tax amount, or invoice total.
- Line items are reconstructed from recognized table headings and positions. Check descriptions, quantities, prices, VAT, and totals against the original before applying the result.
- When a purchase invoice shows only a total VAT amount for several items, the form retains that source amount for review. Enter the tax for each item; the scanner does not guess how to allocate invoice-level VAT.
- The displayed confidence is the OCR model's recognition score. It is not confirmation that an invoice or accounting entry is correct.

## Troubleshooting

If recognition is unavailable, check that the worker is running and ready, its models finished loading, and its token matches the backend. A timeout or busy response can occur when the worker has insufficient CPU capacity or is already processing a scan. The application reports the failure and keeps manual entry available; it does not fall back to a cloud OCR service.

Use synthetic test invoices when checking installation. Keep test recognition results out of issued invoices and posted books.
