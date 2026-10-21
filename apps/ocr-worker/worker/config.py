from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path


def _number(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.environ.get(name, str(default))
    try:
        value = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer") from exc
    if not minimum <= value <= maximum:
        raise ValueError(f"{name} must be between {minimum} and {maximum}")
    return value


@dataclass(frozen=True)
class Settings:
    model_dir: Path
    token: str = ""
    require_token: bool = False
    max_file_bytes: int = 5 * 1024 * 1024
    max_pixels: int = 32_000_000
    max_side: int = 2500
    inference_timeout_seconds: int = 85
    startup_timeout_seconds: int = 300
    cpu_threads: int = 4
    detection_model: str = "PP-OCRv5_mobile_det"
    recognition_model: str = "PP-OCRv5_mobile_rec"
    recognition_batch_size: int = 8

    @classmethod
    def from_environment(cls) -> "Settings":
        require_token = (
            os.environ.get("NODE_ENV", "").lower() == "production"
            or os.environ.get("PADDLEOCR_REQUIRE_TOKEN", "").lower() == "true"
        )
        token = os.environ.get("PADDLEOCR_TOKEN", "")
        if (require_token and not token) or (token and len(token) < 32):
            raise ValueError("PADDLEOCR_TOKEN must contain at least 32 characters when configured or required")
        return cls(
            model_dir=Path(os.environ.get("PADDLEOCR_MODEL_DIR", "/models")).resolve(),
            token=token,
            require_token=require_token,
            max_file_bytes=_number("PADDLEOCR_MAX_FILE_BYTES", 5 * 1024 * 1024, 1024, 10 * 1024 * 1024),
            max_pixels=_number("PADDLEOCR_MAX_PIXELS", 32_000_000, 1_000_000, 50_000_000),
            max_side=_number("PADDLEOCR_MAX_SIDE", 2500, 640, 4000),
            inference_timeout_seconds=_number("PADDLEOCR_INFERENCE_TIMEOUT_SECONDS", 85, 1, 100),
            startup_timeout_seconds=_number("PADDLEOCR_STARTUP_TIMEOUT_SECONDS", 300, 30, 900),
            cpu_threads=_number("PADDLEOCR_CPU_THREADS", 4, 1, 16),
            detection_model=os.environ.get("PADDLEOCR_DETECTION_MODEL", "PP-OCRv5_mobile_det"),
            recognition_model=os.environ.get("PADDLEOCR_RECOGNITION_MODEL", "PP-OCRv5_mobile_rec"),
            recognition_batch_size=_number("PADDLEOCR_RECOGNITION_BATCH_SIZE", 8, 1, 64),
        )

    def prepare_cache_environment(self) -> None:
        # These must be set before importing PaddleX/PaddleOCR. Serving uses local
        # model directories; only the explicit provisioning command downloads.
        os.environ["PADDLE_PDX_CACHE_HOME"] = str(self.model_dir)
        os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"
        os.environ.setdefault("HF_HOME", str(self.model_dir / "huggingface"))
        os.environ.setdefault("MODELSCOPE_CACHE", str(self.model_dir / "modelscope"))
        os.environ.setdefault("PADDLE_HOME", str(self.model_dir / "paddle"))
        # Paddle config owns CPU parallelism. Nested BLAS/OpenMP pools can make
        # recognition dramatically slower on CPU, especially macOS arm64.
        os.environ.setdefault("OMP_NUM_THREADS", "1")
        os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

    def model_path(self, name: str) -> Path:
        return self.model_dir / "official_models" / name
