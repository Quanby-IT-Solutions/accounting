from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import threading
import time

from fastapi.testclient import TestClient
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
