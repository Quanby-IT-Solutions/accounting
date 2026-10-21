from __future__ import annotations

import logging
import math
import multiprocessing
from multiprocessing.connection import Connection
from pathlib import Path
import threading
from typing import Any

import numpy as np

from .config import Settings

logger = logging.getLogger(__name__)


class EngineUnavailable(Exception):
    pass


class RecognitionTimedOut(Exception):
    pass


def _validate_local_models(settings: Settings) -> None:
    for name in (settings.detection_model, settings.recognition_model):
        path = settings.model_path(name)
        if not (path / "inference.yml").is_file() or not (path / "inference.pdiparams").is_file():
            raise EngineUnavailable(
                f"Local model {name} is missing; run python -m worker --download-models first."
            )


def load_model(settings: Settings, *, download: bool = False) -> Any:
    settings.prepare_cache_environment()
    if not download:
        _validate_local_models(settings)
    from paddleocr import PaddleOCR

    options: dict[str, Any] = {
        "text_detection_model_name": settings.detection_model,
        "text_recognition_model_name": settings.recognition_model,
        "use_doc_orientation_classify": False,
        "use_doc_unwarping": False,
        "use_textline_orientation": False,
        "device": "cpu",
        "enable_mkldnn": False,
        "cpu_threads": settings.cpu_threads,
        "text_recognition_batch_size": settings.recognition_batch_size,
        "text_rec_score_thresh": 0.0,
    }
    if not download:
        options["text_detection_model_dir"] = str(settings.model_path(settings.detection_model))
        options["text_recognition_model_dir"] = str(settings.model_path(settings.recognition_model))
    return PaddleOCR(**options)


def normalize_prediction(results: Any, width: int, height: int) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []
    for result in results:
        texts = result.get("rec_texts", [])
        scores = result.get("rec_scores", [])
        polygons = result.get("rec_polys", [])
        if len(texts) != len(scores) or len(texts) != len(polygons):
            raise EngineUnavailable("The recognition result is malformed.")
        if len(texts) > 3000:
            raise EngineUnavailable("The recognition result exceeds the line limit.")
        for text, confidence, polygon in zip(texts, scores, polygons):
            text = str(text).strip()
            score = float(confidence)
            if not text or not math.isfinite(score):
                continue
            if len(text) > 2000:
                raise EngineUnavailable("The recognition result exceeds the text limit.")
            points = np.asarray(polygon, dtype=float)
            if points.shape != (4, 2) or not np.isfinite(points).all():
                raise EngineUnavailable("The recognition coordinates are malformed.")
            points[:, 0] = np.clip(points[:, 0], 0, width)
            points[:, 1] = np.clip(points[:, 1], 0, height)
            lines.append({
                "text": text,
                "confidence": round(min(1.0, max(0.0, score)), 6),
                "box": [[round(float(x), 2), round(float(y), 2)] for x, y in points],
            })
    return lines


def recognize(model: Any, rgb: np.ndarray) -> list[dict[str, Any]]:
    height, width = rgb.shape[:2]
    # Paddle's ndarray input follows OpenCV's BGR convention.
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    return normalize_prediction(model.predict(bgr), width, height)


def _model_process(connection: Connection, settings: Settings) -> None:
    try:
        model = load_model(settings)
        connection.send(("ready", None))
        while True:
            image = connection.recv()
            if image is None:
                return
            try:
                connection.send(("result", recognize(model, image)))
            except Exception:
                # Never send native exception text or invoice contents to an API client.
                logger.error("PaddleOCR inference failed")
                connection.send(("error", None))
    except (EOFError, BrokenPipeError, KeyboardInterrupt):
        pass
    except Exception:
        logger.exception("PaddleOCR initialization failed")
        try:
            connection.send(("error", None))
        except (EOFError, BrokenPipeError):
            pass
    finally:
        connection.close()


class PaddleRecognizer:
    """Keep models warm in one killable process, with no inference queue.

    A native inference operation cannot be cancelled reliably in a Python thread.
    The process boundary enforces the deadline and releases resources on timeout.
    """

    def __init__(self, settings: Settings):
        self.settings = settings
        self._process: multiprocessing.Process | None = None
        self._connection: Connection | None = None
        self._ready = False
        self._lifecycle_lock = threading.Lock()

    @property
    def ready(self) -> bool:
        return self._ready and self._process is not None and self._process.is_alive()

    def start(self) -> None:
        with self._lifecycle_lock:
            if self.ready:
                return
            self._stop()
            _validate_local_models(self.settings)
            context = multiprocessing.get_context("spawn")
            parent, child = context.Pipe()
            self._connection = parent
            self._process = context.Process(target=_model_process, args=(child, self.settings), daemon=True)
            self._process.start()
            child.close()
            try:
                if not parent.poll(self.settings.startup_timeout_seconds):
                    raise EngineUnavailable("The OCR model initialization timed out.")
                status, _ = parent.recv()
                if status != "ready":
                    raise EngineUnavailable("The OCR model could not be initialized.")
                self._ready = True
            except Exception:
                self._stop()
                raise

    def recognize(self, rgb: np.ndarray) -> list[dict[str, Any]]:
        if not self.ready or self._connection is None:
            raise EngineUnavailable("The OCR service is not ready.")
        connection = self._connection
        try:
            connection.send(rgb)
            if not connection.poll(self.settings.inference_timeout_seconds):
                self.stop()
                raise RecognitionTimedOut("The OCR processing deadline was exceeded.")
            status, lines = connection.recv()
            if status != "result":
                raise EngineUnavailable("The document could not be recognized.")
            return lines
        except (EOFError, BrokenPipeError, OSError) as exc:
            self.stop()
            raise EngineUnavailable("The OCR process stopped unexpectedly.") from exc

    def _stop(self) -> None:
        self._ready = False
        if self._process is not None:
            if self._process.is_alive():
                self._process.terminate()
                self._process.join(timeout=2)
            if self._process.is_alive():
                self._process.kill()
                self._process.join(timeout=2)
            self._process.close()
            self._process = None
        if self._connection is not None:
            self._connection.close()
            self._connection = None

    def stop(self) -> None:
        with self._lifecycle_lock:
            self._stop()
