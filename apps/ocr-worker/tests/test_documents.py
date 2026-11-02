from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image
import pytest

from worker.config import Settings
from worker.documents import DocumentError, decode_document


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(model_dir=tmp_path)


def encoded(format: str, *, pages: int = 1, size: tuple[int, int] = (40, 30)) -> bytes:
    image = Image.new("RGB", size, "white")
    result = BytesIO()
    image.save(result, format=format, save_all=pages > 1,
               append_images=[image.copy() for _ in range(pages - 1)])
    return result.getvalue()


@pytest.mark.parametrize("format", ["JPEG", "PNG", "TIFF", "PDF"])
def test_decodes_supported_actual_file_bytes(settings: Settings, format: str) -> None:
    document = decode_document(encoded(format), settings)
    assert document.rgb.ndim == 3
    assert document.rgb.shape[2] == 3
    assert document.rgb.dtype == np.uint8


@pytest.mark.parametrize("format", ["TIFF", "PDF"])
def test_rejects_multiframe_documents(settings: Settings, format: str) -> None:
    with pytest.raises(DocumentError, match="single-page") as error:
        decode_document(encoded(format, pages=2), settings)
    assert error.value.status_code == 422


def test_rejects_forged_or_corrupted_files(settings: Settings) -> None:
    for data in (b"not-an-image.png", b"\x89PNG\r\n\x1a\nbroken", b"%PDF-broken"):
        with pytest.raises(DocumentError) as error:
            decode_document(data, settings)
        assert error.value.status_code == 422


def test_rejects_size_and_pixel_limit_before_inference(tmp_path: Path) -> None:
    with pytest.raises(DocumentError) as error:
        decode_document(b"x" * 1025, Settings(model_dir=tmp_path, max_file_bytes=1024))
    assert error.value.status_code == 413
    with pytest.raises(DocumentError) as error:
        decode_document(encoded("PNG"), Settings(model_dir=tmp_path, max_pixels=100))
    assert error.value.status_code == 413


def test_resizes_large_images_and_reports_processed_coordinates(tmp_path: Path) -> None:
    document = decode_document(encoded("PNG", size=(100, 50)), Settings(model_dir=tmp_path, max_side=40))
    assert document.rgb.shape[:2] == (20, 40)
    assert "coordinates refer to the processed image" in document.warnings[0]


def test_transparency_is_composited_on_white(settings: Settings) -> None:
    data = BytesIO()
    Image.new("RGBA", (10, 10), (0, 0, 0, 0)).save(data, format="PNG")
    assert np.all(decode_document(data.getvalue(), settings).rgb == 255)


def test_pdf_small_print_uses_available_resolution(settings: Settings) -> None:
    document = decode_document(encoded("PDF", size=(595, 842)), settings)
    # A4 at 144 DPI was only 1190 x 1684, discarding useful small-text detail.
    assert document.rgb.shape[:2] == (2500, 1767)
    assert "rendered for recognition" in document.warnings[0]


def test_pdf_render_stays_within_pixel_limit(tmp_path: Path) -> None:
    with pytest.raises(DocumentError) as error:
        decode_document(encoded("PDF", size=(595, 842)), Settings(model_dir=tmp_path, max_pixels=100_000))
    assert error.value.status_code == 413


def test_exif_orientation_is_applied_before_recognition(settings: Settings) -> None:
    image = Image.new("RGB", (40, 20), "white")
    image.putpixel((0, 0), (255, 0, 0))
    exif = image.getexif()
    exif[274] = 6
    data = BytesIO()
    image.save(data, format="PNG", exif=exif)
    document = decode_document(data.getvalue(), settings)
    assert document.rgb.shape[:2] == (40, 20)
    assert document.rgb[0, 19].tolist() == [255, 0, 0]
