import asyncio
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from io import BytesIO
import json
import logging
from pathlib import Path
import subprocess
import sys
import threading
import time
from uuid import UUID

from fastapi.testclient import TestClient
import httpx
from PIL import Image
import pytest

from worker.app import create_app
from worker.config import Settings
from worker.engine import EngineUnavailable, RecognitionTimedOut


class Recognizer:
    ready = False

    def start(self):
        self.ready = True

    def stop(self):
        self.ready = False

    def recognize(self, rgb):
        return [{"text": "Invoice 42", "confidence": 0.99,
                 "box": [[0, 0], [20, 0], [20, 10], [0, 10]]}]


def image_bytes() -> bytes:
    output = BytesIO()
    Image.new("RGB", (40, 30), "white").save(output, format="PNG")
    return output.getvalue()


def upload(client, *, token: str = "private-test-token", data: bytes | None = None):
    return client.post("/recognize", files={"file": ("scan.png", image_bytes() if data is None else data, "image/png")},
                       headers={"Authorization": f"Bearer {token}"})


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(model_dir=tmp_path, token="private-test-token")


def test_requires_token_and_exposes_no_public_docs(settings: Settings) -> None:
    recognizer = Recognizer()
    with TestClient(create_app(settings, recognizer)) as client:
        recognizer.ready = True
        assert upload(client, token="wrong").status_code == 401
        assert client.get("/docs").status_code == 404
        assert client.get("/openapi.json").status_code == 404


def test_returns_bounded_raw_contract(settings: Settings) -> None:
    recognizer = Recognizer()
    with TestClient(create_app(settings, recognizer)) as client:
        recognizer.ready = True
        assert client.get("/health").status_code == 200
        assert client.get("/ready").status_code == 200
        response = upload(client)
        assert response.status_code == 200
        assert response.json() == {
            "schemaVersion": 1, "engine": "paddleocr", "extractionMethod": "paddleocr", "width": 40, "height": 30,
            "lines": [{"text": "Invoice 42", "confidence": 0.99,
                       "box": [[0, 0], [20, 0], [20, 10], [0, 10]]}], "warnings": [],
        }


def test_bad_file_does_not_reach_recognizer(settings: Settings) -> None:
    class NeverCalled(Recognizer):
        def recognize(self, rgb):
            pytest.fail("Invalid file reached inference")
    recognizer = NeverCalled()
    with TestClient(create_app(settings, recognizer)) as client:
        recognizer.ready = True
        assert upload(client, data=b"not an invoice").status_code == 422


@pytest.mark.parametrize("error, expected", [(EngineUnavailable("private diagnostic"), 503),
                                              (RecognitionTimedOut("private diagnostic"), 504)])
def test_sanitizes_engine_failures(settings: Settings, error, expected: int) -> None:
    class Broken(Recognizer):
        def recognize(self, rgb):
            raise error
    recognizer = Broken()
    with TestClient(create_app(settings, recognizer)) as client:
        recognizer.ready = True
        response = upload(client)
        assert response.status_code == expected
        assert "private diagnostic" not in response.text


def test_blank_recognition_requires_clearer_image(settings: Settings) -> None:
    class Blank(Recognizer):
        def recognize(self, rgb):
            return []
    recognizer = Blank()
    with TestClient(create_app(settings, recognizer)) as client:
        recognizer.ready = True
        assert upload(client).status_code == 422


def test_busy_worker_rejects_second_request_instead_of_queuing(settings: Settings) -> None:
    started = threading.Event()
    release = threading.Event()

    class Slow(Recognizer):
        def recognize(self, rgb):
            started.set()
            assert release.wait(5)
            return super().recognize(rgb)

    recognizer = Slow()
    with TestClient(create_app(settings, recognizer)) as client, ThreadPoolExecutor(max_workers=1) as pool:
        recognizer.ready = True
        first = pool.submit(upload, client)
        try:
            assert started.wait(5)
            assert upload(client).status_code == 429
        finally:
            release.set()
        assert first.result(timeout=5).status_code == 200


def test_rejects_oversized_request_body_before_multipart_parse(tmp_path: Path) -> None:
    settings = Settings(model_dir=tmp_path, max_file_bytes=100)
    recognizer = Recognizer()
    with TestClient(create_app(settings, recognizer)) as client:
        response = client.post("/recognize", content=b"x" * (100 + 64 * 1024 + 1))
        assert response.status_code == 413


def test_ready_probe_recovers_from_transient_startup_failure_with_backoff(settings: Settings, monkeypatch) -> None:
    clock = [0.0]
    monkeypatch.setattr("worker.app.monotonic", lambda: clock[0])

    class Transient(Recognizer):
        attempts = 0

        def start(self):
            self.attempts += 1
            if self.attempts == 1:
                raise EngineUnavailable("Temporary model initialization failure")
            self.ready = True

    recognizer = Transient()
    with TestClient(create_app(settings, recognizer)) as client:
        for _ in range(100):
            if recognizer.attempts:
                break
            time.sleep(0.01)
        assert client.get("/ready").status_code == 503
        assert client.get("/ready").status_code == 503
        assert recognizer.attempts == 1
        clock[0] = 16.0
        for _ in range(100):
            response = client.get("/ready")
            if response.status_code == 200:
                break
            time.sleep(0.01)
        assert response.status_code == 200
        assert recognizer.attempts == 2


def test_native_pdf_works_while_neural_models_are_unavailable(settings, digital_pdf) -> None:
    class MissingModels(Recognizer):
        def start(self):
            raise EngineUnavailable("Models are not installed")

        def recognize(self, rgb):
            pytest.fail("Digital PDF should not invoke the image recognizer")

    with TestClient(create_app(settings, MissingModels())) as client:
        response = upload(client, data=digital_pdf())
        assert response.status_code == 200
        body = response.json()
        assert body["extractionMethod"] == "pdf-text"
        assert any(line["text"] == "0000000042" for line in body["lines"])
        assert body["height"] == 2500
        readiness = client.get("/ready")
        assert readiness.status_code == 503
        assert readiness.json()["capabilities"] == {"pdfText": True, "imageOcr": False}
        image_response = upload(client)
        assert image_response.status_code == 503
        assert image_response.json()["code"] == "image_ocr_unavailable"
        assert "Upload the original PDF" in image_response.json()["detail"]


def test_native_pdf_preserves_authentication_even_without_neural_models(settings, digital_pdf) -> None:
    with TestClient(create_app(settings, Recognizer())) as client:
        assert upload(client, token="wrong", data=digital_pdf()).status_code == 401


def test_models_still_initializing_return_a_distinct_temporary_error(settings) -> None:
    release = threading.Event()

    class Initializing(Recognizer):
        def start(self):
            assert release.wait(5)
            self.ready = True

    with TestClient(create_app(settings, Initializing())) as client:
        try:
            response = upload(client)
            assert response.status_code == 503
            assert response.json()["code"] == "image_ocr_starting"
            assert "starting" in response.json()["detail"]
        finally:
            release.set()


class PendingASGIRequest:
    """A real ASGI receive channel whose client can disconnect after upload."""

    def __init__(self, app, *, path="/recognize", method="POST", headers=None):
        request = httpx.Request(method, f"http://worker{path}",
                                files={"file": ("private-customer-invoice.png", image_bytes(), "image/png")}
                                if method == "POST" else None,
                                headers={"Authorization": "Bearer private-test-token", **(headers or {})})
        body = request.read()
        self.messages = []
        self.incoming = asyncio.Queue()
        self.incoming.put_nowait({"type": "http.request", "body": body, "more_body": False})
        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
                 "method": method, "scheme": "http", "path": path, "raw_path": path.encode(),
                 "query_string": b"", "headers": [(name.lower(), value) for name, value in request.headers.raw],
                 "client": ("127.0.0.1", 1234), "server": ("worker", 80)}

        async def send(message):
            self.messages.append(message)

        self.task = asyncio.create_task(app(scope, self.incoming.get, send))

    def disconnect(self):
        self.incoming.put_nowait({"type": "http.disconnect"})

    async def response(self):
        await asyncio.wait_for(asyncio.shield(self.task), timeout=5)
        start = next(message for message in self.messages if message["type"] == "http.response.start")
        body = b"".join(message.get("body", b"") for message in self.messages if message["type"] == "http.response.body")
        return start["status"], json.loads(body)


async def wait_event(event):
    assert await asyncio.to_thread(event.wait, 5), "The worker stage did not start/stop"


async def wait_ready(app):
    for _ in range(100):
        status, _ = await PendingASGIRequest(app, path="/ready", method="GET").response()
        if status == 200:
            return
        await asyncio.sleep(0.01)
    pytest.fail("The worker did not recover")


@pytest.mark.parametrize("signal", ["disconnect", "cancel", "repeated_cancel"])
def test_native_cancellation_drains_before_unlock_and_readiness_restart(settings, signal, caplog):
    class Interrupted(Recognizer):
        def __init__(self):
            self.starts = 0
            self.calls = 0
            self.started = threading.Event()
            self.stopped = threading.Event()
            self.unwind = threading.Event()

        def start(self):
            self.starts += 1
            self.ready = True

        def stop(self):
            self.ready = False
            self.stopped.set()

        def recognize(self, rgb):
            self.calls += 1
            if self.calls == 1:
                self.started.set()
                assert self.stopped.wait(5)
                assert self.unwind.wait(5)
                # Match PaddleRecognizer's closed-pipe handler: a late stop must
                # never kill a replacement started by a concurrent /ready probe.
                self.stop()
                raise EngineUnavailable("private-native-invoice-content")
            return super().recognize(rgb)

    async def scenario():
        recognizer = Interrupted()
        app = create_app(settings, recognizer)
        async with app.router.lifespan_context(app):
            await wait_ready(app)
            request = PendingASGIRequest(app)
            try:
                await wait_event(recognizer.started)
                if signal == "disconnect":
                    request.disconnect()
                else:
                    request.task.cancel()
                await wait_event(recognizer.stopped)
                if signal == "repeated_cancel":
                    request.task.cancel()
                    await asyncio.sleep(0)
                    request.task.cancel()
                assert not request.task.done()
                assert (await PendingASGIRequest(app).response())[0] == 429
                assert (await PendingASGIRequest(app, path="/ready", method="GET").response())[0] == 503
                assert recognizer.starts == 1
                recognizer.unwind.set()
                if signal == "disconnect":
                    status, body = await request.response()
                    assert status == 499
                    assert body["code"] == "caller_disconnected"
                else:
                    with pytest.raises(asyncio.CancelledError):
                        await asyncio.wait_for(asyncio.shield(request.task), timeout=5)
                await wait_ready(app)
                assert recognizer.starts == 2
                assert (await PendingASGIRequest(app).response())[0] == 200
                assert recognizer.ready
            finally:
                recognizer.unwind.set()
                await asyncio.gather(request.task, return_exceptions=True)

    caplog.set_level(logging.INFO, logger="uvicorn.error.ocr")
    asyncio.run(scenario())
    assert "ocr_request_cancelled" in caplog.text
    assert "status=499" in caplog.text
    assert "private-native-invoice-content" not in caplog.text
    assert "private-customer-invoice" not in caplog.text
    assert "private-test-token" not in caplog.text


@pytest.mark.parametrize("signal", ["disconnect", "cancel"])
def test_decode_cancellation_drains_without_stopping_healthy_models(settings, monkeypatch, signal):
    from worker.documents import decode_document

    started = threading.Event()
    release = threading.Event()
    calls = 0

    def slow_decode(*args):
        nonlocal calls
        calls += 1
        if calls == 1:
            started.set()
            assert release.wait(5)
        return decode_document(*args)

    class Tracked(Recognizer):
        starts = 0
        stops = 0
        recognitions = 0

        def start(self):
            self.starts += 1
            super().start()

        def stop(self):
            self.stops += 1
            super().stop()

        def recognize(self, rgb):
            self.recognitions += 1
            return super().recognize(rgb)

    async def scenario():
        recognizer = Tracked()
        app = create_app(settings, recognizer)
        async with app.router.lifespan_context(app):
            await wait_ready(app)
            request = PendingASGIRequest(app)
            try:
                await wait_event(started)
                if signal == "disconnect":
                    request.disconnect()
                    # Let the monitor observe the actual receive-channel event.
                    for _ in range(100):
                        if request.incoming.empty():
                            break
                        await asyncio.sleep(0.01)
                    assert request.incoming.empty()
                else:
                    request.task.cancel()
                    await asyncio.sleep(0)
                assert not request.task.done()
                assert (await PendingASGIRequest(app).response())[0] == 429
                assert recognizer.stops == 0
                release.set()
                if signal == "disconnect":
                    assert (await request.response())[0] == 499
                else:
                    with pytest.raises(asyncio.CancelledError):
                        await request.task
                assert recognizer.recognitions == 0
                assert recognizer.starts == 1
                assert (await PendingASGIRequest(app).response())[0] == 200
                assert recognizer.ready
            finally:
                release.set()
                await asyncio.gather(request.task, return_exceptions=True)

    monkeypatch.setattr("worker.app.decode_document", slow_decode)
    asyncio.run(scenario())


def test_timeout_returns_safe_504_then_reinitializes_for_the_next_request(settings, caplog):
    class TimesOutOnce(Recognizer):
        starts = 0
        calls = 0

        def start(self):
            self.starts += 1
            super().start()

        def recognize(self, rgb):
            self.calls += 1
            if self.calls == 1:
                self.stop()
                raise RecognitionTimedOut("private-native-timeout-details")
            return super().recognize(rgb)

    caplog.set_level(logging.INFO, logger="uvicorn.error.ocr")
    recognizer = TimesOutOnce()
    with TestClient(create_app(settings, recognizer)) as client:
        for _ in range(100):
            if recognizer.ready:
                break
            time.sleep(0.01)
        response = upload(client)
        assert response.status_code == 504
        assert "private-native" not in response.text
        for _ in range(100):
            if client.get("/ready").status_code == 200:
                break
            time.sleep(0.01)
        assert recognizer.starts == 2
        assert upload(client).status_code == 200
    assert "ocr_request_timeout" in caplog.text
    assert "stage=inference status=504 outcome=timeout" in caplog.text
    assert "private-native-timeout-details" not in caplog.text


@pytest.mark.parametrize("request_id, expected", [
    ("{0B8848D7-99C3-4B29-887B-412AEAA514CF}", "0b8848d7-99c3-4b29-887b-412aeaa514cf"),
    ("private-header-value", None), ("x" * 100, None),
])
def test_request_ids_are_canonical_and_logs_exclude_document_secret_and_native_details(settings, caplog, request_id, expected):
    class PrivateFailure(Recognizer):
        def recognize(self, rgb):
            raise EngineUnavailable("private-native-text-and-credentials")

    caplog.set_level(logging.INFO, logger="uvicorn.error.ocr")
    settings = replace(settings, detection_model="private-model\nsecret", recognition_model="private/model/path")
    with TestClient(create_app(settings, PrivateFailure())) as client:
        response = client.post("/recognize",
                               files={"file": ("private-customer-invoice.png", image_bytes(), "image/png")},
                               headers={"Authorization": "Bearer private-test-token", "X-OCR-Request-Id": request_id})
        assert response.status_code == 503
        correlation = response.headers["x-ocr-request-id"]
        assert str(UUID(correlation)) == correlation
        if expected:
            assert correlation == expected
        assert f"requestId={correlation}" in caplog.text
        assert "ocr_request_start" in caplog.text
        assert f"ocr_stage_start requestId={correlation} stage=decode" in caplog.text
        assert f"ocr_stage_start requestId={correlation} stage=inference" in caplog.text
        assert f"ocr_stage_complete requestId={correlation} stage=decode outcome=success durationMs=" in caplog.text
        assert "ocr_request_complete" in caplog.text
        assert "stage=inference status=503" in caplog.text
        assert "durationMs=" in caplog.text
    for private in ("private-native", "private-customer", "private-test-token", "private-header", "private-model", "private/model"):
        assert private not in caplog.text


def test_body_limit_and_multipart_validation_responses_include_correlation(settings):
    with TestClient(create_app(settings, Recognizer())) as client:
        for response in (client.post("/recognize", headers={"Content-Length": "invalid"}),
                         client.post("/recognize", headers={"Content-Length": str(settings.max_file_bytes + 65537)}),
                         client.post("/recognize", data={"wrong-field": "value"})):
            assert response.status_code in (400, 413, 422)
            correlation = response.headers["x-ocr-request-id"]
            assert str(UUID(correlation)) == correlation


def test_request_info_logs_are_visible_with_the_actual_uvicorn_logging_configuration():
    result = subprocess.run([sys.executable, "-c", """
import logging
from uvicorn import Config
from worker.app import create_app
Config(create_app, factory=True).configure_logging()
logging.getLogger('uvicorn.error.ocr').info('ocr_request_start requestId=synthetic-log-probe stage=upload')
logging.getLogger('uvicorn.error.ocr').info('ocr_request_complete requestId=synthetic-log-probe stage=response status=200 durationMs=1')
"""], capture_output=True, text=True, check=True)
    assert "INFO:" in result.stderr
    assert "ocr_request_start requestId=synthetic-log-probe" in result.stderr
    assert "ocr_request_complete requestId=synthetic-log-probe" in result.stderr
