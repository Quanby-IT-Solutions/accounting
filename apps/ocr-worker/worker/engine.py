from __future__ import annotations

import logging
import math
import multiprocessing
from multiprocessing.connection import Connection
from pathlib import Path
import threading
from time import monotonic
from typing import Any

import numpy as np
from PIL import Image, ImageOps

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
    try:
        predictions = iter(results)
    except TypeError as exc:
        raise EngineUnavailable("The recognition result is malformed.") from exc
    for result in predictions:
        if not hasattr(result, "get") or result.get("error"):
            raise EngineUnavailable("The recognition result is malformed.")
        texts = result.get("rec_texts", [])
        scores = result.get("rec_scores", [])
        polygons = result.get("rec_polys", [])
        if any(value is None for value in (texts, scores, polygons)):
            raise EngineUnavailable("The recognition result is malformed.")
        if len(texts) != len(scores) or len(texts) != len(polygons):
            raise EngineUnavailable("The recognition result is malformed.")
        if len(lines) + len(texts) > 3000:
            raise EngineUnavailable("The recognition result exceeds the line limit.")
        for text, confidence, polygon in zip(texts, scores, polygons):
            if not isinstance(text, str):
                raise EngineUnavailable("The recognition result is malformed.")
            text = text.strip()
            try:
                score = float(confidence)
            except (TypeError, ValueError) as exc:
                raise EngineUnavailable("The recognition result is malformed.") from exc
            if not text or not math.isfinite(score):
                continue
            if len(text) > 2000:
                raise EngineUnavailable("The recognition result exceeds the text limit.")
            try:
                points = np.array(polygon, dtype=float, copy=True)
            except (TypeError, ValueError) as exc:
                raise EngineUnavailable("The recognition coordinates are malformed.") from exc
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


def _predict(model: Any, rgb: np.ndarray) -> list[dict[str, Any]]:
    # Paddle's ndarray input follows OpenCV's BGR convention.
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    return normalize_prediction(model.predict(bgr), rgb.shape[1], rgb.shape[0])


def _text_evidence(lines: list[dict[str, Any]]) -> float:
    # A long, low-confidence noise string must not displace readable text.
    return sum(
        min(80, sum(character.isalnum() for character in line["text"])) * line["confidence"] ** 2
        for line in lines if line["confidence"] >= 0.6
    )


def _weak_result(lines: list[dict[str, Any]]) -> bool:
    meaningful = sum(line["confidence"] >= 0.6 and sum(character.isalnum() for character in line["text"]) >= 3
                     for line in lines)
    characters = sum(min(80, sum(character.isalnum() for character in line["text"]))
                     for line in lines if line["confidence"] >= 0.6)
    # A readable merchant heading alone is still a sparse invoice result.
    return meaningful < 3 or characters < 20 or _text_evidence(lines) / max(1, characters) < 0.75 ** 2


def _result_quality(lines: list[dict[str, Any]]) -> tuple[int, float]:
    # Favor recovered invoice coverage over a single long merchant name, while
    # requiring confidence before another line can improve the selection.
    readable = sum(line["confidence"] >= 0.75 and sum(character.isalnum() for character in line["text"]) >= 3
                   for line in lines)
    return readable, _text_evidence(lines)


def _retry_rotations(rgb: np.ndarray, lines: list[dict[str, Any]]) -> tuple[int, int]:
    # Prefer the detected text direction when detection found weak vertical text.
    if lines:
        tall = sum(np.ptp(np.asarray(line["box"]), axis=0)[1]
                   > 1.5 * np.ptp(np.asarray(line["box"]), axis=0)[0] for line in lines)
        if tall > len(lines) / 2:
            return (1, 3)
    # No extra orientation model is required. Text rows produce stronger ink
    # projections across rows; sideways rows produce stronger column projections.
    image = Image.fromarray(rgb).convert("L")
    image.thumbnail((512, 512))
    gray = np.asarray(image)
    threshold = (float(gray.min()) + float(gray.max())) / 2
    ink = gray < threshold
    ys, xs = np.nonzero(ink)
    if len(xs):
        ink = ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        if ink.mean(axis=0).var() > 1.8 * ink.mean(axis=1).var():
            return (1, 3)
    return (0, 2)


def _enhance(rgb: np.ndarray) -> np.ndarray:
    image = ImageOps.autocontrast(Image.fromarray(rgb).convert("L"))
    # Recover small text without expanding every large scan or exceeding a 2x
    # enlargement. This is an inference-only image; response dimensions stay fixed.
    factor = min(2.0, 1600 / max(image.size))
    if factor > 1:
        image = image.resize((round(image.width * factor), round(image.height * factor)),
                             Image.Resampling.LANCZOS)
    return np.asarray(image.convert("RGB"))


def _restore_coordinates(lines: list[dict[str, Any]], turns: int, scaled_size: tuple[int, int],
                         original_size: tuple[int, int]) -> list[dict[str, Any]]:
    scaled_width, scaled_height = scaled_size
    width, height = original_size
    restored: list[dict[str, Any]] = []
    for line in lines:
        points = np.asarray(line["box"], dtype=float)
        x, y = points[:, 0].copy(), points[:, 1].copy()
        # Coordinates describe pixel edges, so use width/height (not width - 1).
        if turns == 1:
            points[:, 0], points[:, 1] = scaled_width - y, x
        elif turns == 2:
            points[:, 0], points[:, 1] = scaled_width - x, scaled_height - y
        elif turns == 3:
            points[:, 0], points[:, 1] = y, scaled_height - x
        points[:, 0] = np.clip(points[:, 0] * width / scaled_width, 0, width)
        points[:, 1] = np.clip(points[:, 1] * height / scaled_height, 0, height)
        restored.append({**line, "box": [[round(float(x), 2), round(float(y), 2)] for x, y in points]})
    return restored


def recognize(model: Any, rgb: np.ndarray, *, timeout_seconds: float = 85) -> list[dict[str, Any]]:
    if (not isinstance(rgb, np.ndarray) or rgb.ndim != 3 or rgb.shape[2] != 3
            or not rgb.shape[0] or not rgb.shape[1] or rgb.dtype != np.uint8):
        raise EngineUnavailable("The recognition image is malformed.")
    # Uniform blank pages cannot contain text. Avoid retries and native inference.
    if np.all(rgb == rgb[0, 0]):
        return []
    started = monotonic()
    deadline = started + timeout_seconds
    best = _predict(model, rgb)
    last_duration = monotonic() - started
    if not _weak_result(best):
        return best
    enhanced = _enhance(rgb)
    height, width = rgb.shape[:2]
    # Detection cost grows with image area. A 2x enlargement has four times as
    # many pixels; do not budget it as though it were another original-size pass.
    retry_duration_estimate = last_duration * (enhanced.shape[0] * enhanced.shape[1]) / (height * width)
    # At most three native passes in total, and only weak scans incur retries.
    # The parent process still enforces the hard inference deadline.
    for turns in _retry_rotations(rgb, best):
        if deadline - monotonic() <= max(1.0, retry_duration_estimate * 1.5):
            break
        attempt_started = monotonic()
        try:
            candidate = _predict(model, np.rot90(enhanced, turns))
        except Exception:
            if not best:
                raise
            # A recovery attempt must not discard usable primary recognition.
            logger.warning("PaddleOCR recovery attempt failed")
            break
        last_duration = monotonic() - attempt_started
        retry_duration_estimate = max(retry_duration_estimate, last_duration)
        candidate = _restore_coordinates(candidate, turns, (enhanced.shape[1], enhanced.shape[0]),
                                         (width, height))
        if _result_quality(candidate) > _result_quality(best):
            best = candidate
        if not _weak_result(best):
            break
    return best


def _model_process(connection: Connection, settings: Settings) -> None:
    try:
        model = load_model(settings)
        connection.send(("ready", None))
        while True:
            image = connection.recv()
            if image is None:
                return
            try:
                connection.send(("result", recognize(model, image, timeout_seconds=settings.inference_timeout_seconds)))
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
