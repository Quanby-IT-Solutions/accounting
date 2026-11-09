from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import hmac
import logging
from time import monotonic
from typing import Any

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from starlette.responses import JSONResponse

from .config import Settings
from .documents import DocumentError, decode_document
from .engine import EngineUnavailable, PaddleRecognizer, RecognitionTimedOut

logger = logging.getLogger(__name__)


class BodyLimitMiddleware:
    def __init__(self, app: Any, max_bytes: int):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers", []))
        try:
            length = int(headers.get(b"content-length", b"0"))
        except ValueError:
            await JSONResponse({"detail": "Invalid Content-Length header."}, status_code=400)(scope, receive, send)
            return
        if length < 0 or length > self.max_bytes:
            await JSONResponse({"detail": "The upload exceeds the size limit."}, status_code=413)(scope, receive, send)
            return
        total = 0

        async def limited_receive() -> Any:
            nonlocal total
            message = await receive()
            total += len(message.get("body", b""))
            if total > self.max_bytes:
                raise HTTPException(413, "The upload exceeds the size limit.")
            return message

        await self.app(scope, limited_receive, send)


def create_app(settings: Settings | None = None, recognizer: Any | None = None) -> FastAPI:
    settings = settings or Settings.from_environment()
    recognizer = recognizer or PaddleRecognizer(settings)
    inference_lock = asyncio.Lock()
    startup_task: asyncio.Task[None] | None = None
    closing = False
    retry_not_before = 0.0
    initialization_failed = False

    async def initialize() -> None:
        nonlocal retry_not_before, initialization_failed
        initialization_failed = False
        try:
            await asyncio.to_thread(recognizer.start)
        except Exception:
            initialization_failed = True
            retry_not_before = monotonic() + 15
            logger.exception("OCR service is unavailable; verify the local model cache")

    def restart_if_needed() -> None:
        nonlocal startup_task
        if (not closing and not recognizer.ready and monotonic() >= retry_not_before
                and (startup_task is None or startup_task.done())):
            startup_task = asyncio.create_task(initialize())

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        nonlocal closing
        restart_if_needed()
        yield
        closing = True
        # start() and stop() share a lifecycle lock, so no child can survive shutdown.
        await asyncio.to_thread(recognizer.stop)
        if startup_task is not None:
            await startup_task

    app = FastAPI(title="Quanby Computerized Accounting System private OCR worker", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.add_middleware(BodyLimitMiddleware, max_bytes=settings.max_file_bytes + 64 * 1024)

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "engine": "paddleocr"}

    @app.get("/ready")
    async def ready() -> JSONResponse:
        # Compose may withhold the backend until this endpoint is healthy, so
        # recovery must not depend on a document request reaching the worker.
        restart_if_needed()
        available = recognizer.ready
        return JSONResponse({
            "status": "ready" if available else "not_ready", "engine": "paddleocr",
            "capabilities": {"pdfText": True, "imageOcr": available},
            "message": ("Image OCR models are ready." if available else
                        "Image OCR models are not ready. Verify local model setup and worker logs; supported digital PDFs can still be processed."),
        }, status_code=200 if available else 503)

    @app.post("/recognize", response_model=None)
    async def recognize_document(file: UploadFile = File(...), authorization: str | None = Header(None)) -> dict[str, Any] | JSONResponse:
        try:
            if settings.token and not hmac.compare_digest(authorization or "", f"Bearer {settings.token}"):
                raise HTTPException(401, "The internal OCR token is invalid.")
            if inference_lock.locked():
                raise HTTPException(429, "The OCR service is processing another document. Try again shortly.")
            async with inference_lock:
                data = await file.read(settings.max_file_bytes + 1)
                document = await asyncio.to_thread(decode_document, data, settings)
                if document.text_lines is not None:
                    lines = document.text_lines
                    method = "pdf-text"
                else:
                    if not recognizer.ready:
                        restart_if_needed()
                        code = "image_ocr_unavailable" if initialization_failed else "image_ocr_starting"
                        message = ("Image OCR is unavailable on this computer. Upload the original PDF or ask your administrator to start the OCR image service."
                                   if initialization_failed else
                                   "Image OCR is starting. Try again shortly or upload the original digital PDF.")
                        return JSONResponse({"code": code, "detail": message}, status_code=503)
                    lines = await asyncio.to_thread(recognizer.recognize, document.rgb)
                    method = "paddleocr"
                if not lines:
                    raise HTTPException(422, "No readable text was found. Upload a clearer image.")
                return {"schemaVersion": 1, "engine": "paddleocr", "extractionMethod": method,
                        "width": document.width, "height": document.height,
                        "lines": lines, "warnings": document.warnings}
        except DocumentError as exc:
            raise HTTPException(exc.status_code, str(exc)) from exc
        except RecognitionTimedOut as exc:
            restart_if_needed()
            raise HTTPException(504, "The OCR processing deadline was exceeded. Try a clearer or smaller image.") from exc
        except EngineUnavailable as exc:
            restart_if_needed()
            raise HTTPException(503, "The OCR service could not process the document.") from exc
        finally:
            await file.close()

    return app
