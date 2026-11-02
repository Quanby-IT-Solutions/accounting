from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
import math
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError
import numpy as np

from .config import Settings


class DocumentError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


@dataclass
class DecodedDocument:
    rgb: np.ndarray
    warnings: list[str]


def _check_dimensions(width: int, height: int, settings: Settings) -> None:
    if width <= 0 or height <= 0:
        raise DocumentError(422, "The document has invalid dimensions.")
    if width * height > settings.max_pixels:
        raise DocumentError(413, "The image dimensions exceed the processing limit.")


def _finish(image: Image.Image, settings: Settings) -> DecodedDocument:
    notes: list[str] = []
    image = ImageOps.exif_transpose(image)
    if "A" in image.getbands() or image.mode == "P":
        rgba = image.convert("RGBA")
        background = Image.new("RGBA", image.size, "white")
        image = Image.alpha_composite(background, rgba).convert("RGB")
    else:
        image = image.convert("RGB")
    if max(image.size) > settings.max_side:
        image.thumbnail((settings.max_side, settings.max_side), Image.Resampling.LANCZOS)
        notes.append("The document was resized for recognition; coordinates refer to the processed image.")
    return DecodedDocument(np.asarray(image).copy(), notes)


def _decode_pdf(data: bytes, settings: Settings) -> DecodedDocument:
    import pypdfium2 as pdfium

    try:
        with pdfium.PdfDocument(data) as document:
            if len(document) != 1:
                raise DocumentError(422, "Upload a single-page PDF or an image of one invoice.")
            page = document[0]
            try:
                width, height = page.get_size()
                if width <= 0 or height <= 0 or max(width, height) > 14400:
                    raise DocumentError(413, "The PDF page dimensions exceed the processing limit.")
                # Render directly at a bounded resolution, avoiding a large intermediate bitmap.
                # Preserve small print up to 300 DPI, bounded by the same maximum
                # side and pixel limits as uploaded images (PDF sizes are points).
                scale = min(300 / 72, settings.max_side / max(width, height))
                _check_dimensions(math.ceil(width * scale), math.ceil(height * scale), settings)
                bitmap = page.render(scale=scale)
                try:
                    result = _finish(bitmap.to_pil().copy(), settings)
                    result.warnings.insert(0, "The single-page PDF was rendered for recognition.")
                    return result
                finally:
                    bitmap.close()
            finally:
                page.close()
    except DocumentError:
        raise
    except Exception as exc:
        raise DocumentError(422, "The PDF could not be opened. Upload an unencrypted, valid single-page PDF.") from exc


def decode_document(data: bytes, settings: Settings) -> DecodedDocument:
    if not data:
        raise DocumentError(400, "The uploaded file is empty.")
    if len(data) > settings.max_file_bytes:
        raise DocumentError(413, "The uploaded file exceeds the size limit.")
    if data[:5] == b"%PDF-":
        return _decode_pdf(data, settings)
    # Identify actual bytes, not the filename or browser-provided MIME type.
    is_image = (
        data.startswith(b"\xff\xd8\xff")
        or data.startswith(b"\x89PNG\r\n\x1a\n")
        or data.startswith((b"II*\x00", b"MM\x00*"))
    )
    if not is_image:
        raise DocumentError(422, "Upload a JPEG, PNG, single-page TIFF, or single-page PDF.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as image:
                if image.format not in {"JPEG", "PNG", "TIFF"}:
                    raise DocumentError(422, "The image format is not supported.")
                _check_dimensions(*image.size, settings)
                if getattr(image, "n_frames", 1) != 1:
                    raise DocumentError(422, "Upload a single-page image of one invoice.")
                image.load()
                return _finish(image, settings)
    except DocumentError:
        raise
    except (Image.DecompressionBombWarning, Image.DecompressionBombError) as exc:
        raise DocumentError(413, "The image dimensions exceed the processing limit.") from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise DocumentError(422, "The image is damaged or could not be decoded.") from exc
