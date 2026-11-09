from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import hmac
import logging
import re
from time import monotonic
from typing import Any
from uuid import UUID, uuid4

from fastapi import FastAPI, File, Header, HTTPException, Request, UploadFile
from starlette.responses import JSONResponse

from .config import Settings
from .documents import DocumentError, decode_document
from .engine import EngineUnavailable, PaddleRecognizer, RecognitionTimedOut

logger = logging.getLogger("uvicorn.error.ocr")


class CallerDisconnected(Exception):
    pass


async def _drain(task: asyncio.Task[Any]) -> bool:
    """Finish cleanup even if the caller cancels again while it is running."""
    cancelled = False
    while not task.done():
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError:
            cancelled = True
        except Exception:
            break
    return cancelled


async def _run_stage(request: Request, function: Any, *args: Any, recognizer: Any = None) -> Any:
    stage = request.state.ocr_stage
    request_id = request.state.ocr_request_id
    started = monotonic()
    outcome = "error"
    logger.info("ocr_stage_start requestId=%s stage=%s", request_id, stage)
    # Cancelling to_thread only cancels its awaiter, not the running thread. Keep
    # the actual task alive until any native child and its thread have stopped.
    work = asyncio.create_task(asyncio.to_thread(function, *args))

    async def watch_disconnect() -> None:
        while not await request.is_disconnected():
            await asyncio.sleep(0.05)

    monitor = asyncio.create_task(watch_disconnect())

    async def cleanup() -> None:
        monitor.cancel()
        await asyncio.gather(monitor, return_exceptions=True)
        try:
            if recognizer is not None and not work.done():
                await asyncio.to_thread(recognizer.stop)
        finally:
            # stop() can make recognize() raise while it unwinds. Observe that
            # result before releasing inference_lock or starting a replacement.
            await asyncio.gather(work, return_exceptions=True)

    try:
        done, _ = await asyncio.wait((work, monitor), return_when=asyncio.FIRST_COMPLETED)
        if work in done:
            result = work.result()
            outcome = "success"
            return result
        monitor.result()
        outcome = "cancelled"
        raise CallerDisconnected
    except asyncio.CancelledError:
        outcome = "cancelled"
        raise
    except RecognitionTimedOut:
        outcome = "timeout"
        raise
    finally:
        finishing = asyncio.create_task(cleanup())
        interrupted = await _drain(finishing)
        if interrupted:
            outcome = "cancelled"
        logger.info("ocr_stage_complete requestId=%s stage=%s outcome=%s durationMs=%d",
                    request_id, stage, outcome, max(0, round((monotonic() - started) * 1000)))
        finishing.result()
        if interrupted:
            raise asyncio.CancelledError


class RequestTraceMiddleware:
    def __init__(self, app: Any, settings: Settings):
        self.app = app
        self.settings = settings

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] != "http" or scope.get("path") != "/recognize":
            await self.app(scope, receive, send)
            return
        raw_id = dict(scope.get("headers", [])).get(b"x-ocr-request-id", b"")
        try:
            request_id = str(UUID(raw_id.decode("ascii"))) if len(raw_id) <= 64 else str(uuid4())
        except (ValueError, UnicodeDecodeError):
            request_id = str(uuid4())
        state = scope.setdefault("state", {})
        state["ocr_request_id"] = request_id
        state["ocr_stage"] = "upload"
        state["ocr_outcome"] = "error"
        started = monotonic()
        status = 500

        def model_label(value: str) -> str:
            return value if re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", value) else "custom"

        logger.info("ocr_request_start requestId=%s stage=upload detectionModel=%s recognitionModel=%s cpuThreads=%d",
                    request_id, model_label(self.settings.detection_model),
                    model_label(self.settings.recognition_model), self.settings.cpu_threads)

        async def traced_send(message: Any) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = [(name, value) for name, value in message.get("headers", [])
                           if name.lower() != b"x-ocr-request-id"]
                message = {**message, "headers": [*headers, (b"x-ocr-request-id", request_id.encode("ascii"))]}
            await send(message)

        try:
            await self.app(scope, receive, traced_send)
        except asyncio.CancelledError:
            status = 499
            state["ocr_outcome"] = "cancelled"
            raise
        finally:
            outcome = state["ocr_outcome"]
            event = "cancelled" if outcome == "cancelled" else "timeout" if outcome == "timeout" else "complete"
            logger.info("ocr_request_%s requestId=%s stage=%s status=%d outcome=%s durationMs=%d",
                        event, request_id, state["ocr_stage"], status, outcome,
                        max(0, round((monotonic() - started) * 1000)))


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
            logger.error("OCR service is unavailable; verify the local model cache")

    def restart_if_needed() -> None:
        nonlocal startup_task
        if (not closing and not inference_lock.locked() and not recognizer.ready and monotonic() >= retry_not_before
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
    # Added last so rejected multipart/body-limit requests are correlated too.
    app.add_middleware(RequestTraceMiddleware, settings=settings)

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
    async def recognize_document(request: Request, file: UploadFile = File(...), authorization: str | None = Header(None)) -> dict[str, Any] | JSONResponse:
        try:
            if settings.token and not hmac.compare_digest(authorization or "", f"Bearer {settings.token}"):
                raise HTTPException(401, "The internal OCR token is invalid.")
            if inference_lock.locked():
                raise HTTPException(429, "The OCR service is processing another document. Try again shortly.")
            async with inference_lock:
                request.state.ocr_stage = "read"
                data = await file.read(settings.max_file_bytes + 1)
                request.state.ocr_stage = "decode"
                document = await _run_stage(request, decode_document, data, settings)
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
                    request.state.ocr_stage = "inference"
                    lines = await _run_stage(request, recognizer.recognize, document.rgb, recognizer=recognizer)
                    method = "paddleocr"
                if not lines:
                    raise HTTPException(422, "No readable text was found. Upload a clearer image.")
                request.state.ocr_stage = "response"
                request.state.ocr_outcome = "success"
                return {"schemaVersion": 1, "engine": "paddleocr", "extractionMethod": method,
                        "width": document.width, "height": document.height,
                        "lines": lines, "warnings": document.warnings}
        except DocumentError as exc:
            raise HTTPException(exc.status_code, str(exc)) from exc
        except RecognitionTimedOut as exc:
            request.state.ocr_outcome = "timeout"
            restart_if_needed()
            raise HTTPException(504, "The OCR processing deadline was exceeded. Try a clearer or smaller image.") from exc
        except EngineUnavailable as exc:
            restart_if_needed()
            raise HTTPException(503, "The OCR service could not process the document.") from exc
        except CallerDisconnected:
            request.state.ocr_outcome = "cancelled"
            return JSONResponse({"code": "caller_disconnected", "detail": "The OCR request was cancelled."}, status_code=499)
        finally:
            closing_file = asyncio.create_task(file.close())
            interrupted = await _drain(closing_file)
            closing_file.result()
            restart_if_needed()
            if interrupted:
                raise asyncio.CancelledError

    return app
