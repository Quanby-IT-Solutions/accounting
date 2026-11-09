from __future__ import annotations

from dataclasses import dataclass
from contextlib import closing
from ctypes import c_uint
from io import BytesIO
import math
from typing import Any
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
    rgb: np.ndarray | None
    warnings: list[str]
    text_lines: list[dict[str, Any]] | None = None
    width: int = 0
    height: int = 0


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
    return DecodedDocument(np.asarray(image).copy(), notes, width=image.width, height=image.height)


def _pdf_text_lines(page: Any, scale: float) -> list[dict[str, Any]] | None:
    """Use complete, visible digital text; scans and ambiguous layers still need OCR."""
    import pypdfium2.raw as raw

    width, height = page.get_size()
    if page.get_rotation() != 0 or any(abs(a - b) > 0.01 for a, b in
                                      zip(page.get_bbox(), (0, 0, width, height))):
        return None
    if raw.FPDFPage_GetAnnotCount(page):
        return None
    image_area = 0.0
    # A logo is allowed, but a scan or mixed raster/text invoice must use OCR.
    for count, obj in enumerate(page.get_objects()):
        if count >= 20_000:
            return None
        if obj.type == raw.FPDF_PAGEOBJ_IMAGE:
            left, bottom, right, top = obj.get_bounds()
            image_area += max(0, right - left) * max(0, top - bottom)
            if image_area > width * height * 0.05:
                return None

    with closing(page.get_textpage()) as textpage:
        count = textpage.count_chars()
        if not 40 <= count <= 30_000:
            return None
        lines: list[dict[str, Any]] = []
        text: list[str] = []
        boxes: list[tuple[float, float, float, float]] = []
        alphanumeric = 0

        def flush() -> None:
            if not text:
                return
            left = min(box[0] for box in boxes) * scale
            right = max(box[2] for box in boxes) * scale
            top = (height - max(box[3] for box in boxes)) * scale
            bottom = (height - min(box[1] for box in boxes)) * scale
            lines.append({
                "text": "".join(text),
                # This measures text-layer fidelity, not invoice correctness.
                "confidence": 0.99,
                "box": [[round(left, 2), round(top, 2)], [round(right, 2), round(top, 2)],
                        [round(right, 2), round(bottom, 2)], [round(left, 2), round(bottom, 2)]],
            })
            text.clear()
            boxes.clear()

        for index in range(count):
            code = raw.FPDFText_GetUnicode(textpage, index)
            if code == 0 or code == 0xfffd or raw.FPDFText_HasUnicodeMapError(textpage, index) == 1:
                return None
            character = chr(code)
            if character.isspace():
                flush()
                continue
            if not character.isprintable():
                return None
            obj = raw.FPDFText_GetTextObject(textpage, index)
            mode = raw.FPDFTextObj_GetTextRenderMode(obj) if obj else -1
            if mode not in (0, 1, 2):
                return None
            red, green, blue, alpha = c_uint(), c_uint(), c_uint(), c_uint()
            color = raw.FPDFText_GetStrokeColor if mode == 1 else raw.FPDFText_GetFillColor
            if not color(textpage, index, red, green, blue, alpha) or alpha.value != 255:
                return None
            if min(red.value, green.value, blue.value) > 245:
                return None
            box = textpage.get_charbox(index)
            if (not all(math.isfinite(value) for value in box) or box[2] <= box[0] or box[3] <= box[1]
                    or box[0] < 0 or box[1] < 0 or box[2] > width or box[3] > height):
                return None
            if boxes and (abs(box[1] - boxes[-1][1]) > max(box[3] - box[1], boxes[-1][3] - boxes[-1][1])
                          or box[0] - boxes[-1][2] > max(3, (box[3] - box[1]) * 0.7)):
                flush()
            text.append(character)
            boxes.append(box)
            alphanumeric += character.isalnum()
            if len(text) > 2000 or len(lines) >= 3000:
                return None
        flush()
        return lines if len(lines) >= 8 and alphanumeric >= 40 else None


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
                # PDFium's text coordinates are mapped to the same bounded page
                # scale as raster OCR. Do not load the neural model for digital PDFs.
                try:
                    lines = _pdf_text_lines(page, scale)
                except Exception:
                    # An unsupported text layer must not prevent raster recognition.
                    lines = None
                if lines is not None:
                    return DecodedDocument(
                        None,
                        ["Embedded PDF text was extracted without image OCR; verify all invoice fields and any content shown only in images."],
                        text_lines=lines, width=math.ceil(width * scale), height=math.ceil(height * scale),
                    )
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
