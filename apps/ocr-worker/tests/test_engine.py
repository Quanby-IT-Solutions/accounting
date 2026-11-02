from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

from worker.config import Settings
from worker.engine import EngineUnavailable, normalize_prediction, recognize, load_model


def prediction(texts=None, scores=None, polygons=None):
    return [{"rec_texts": [" Invoice 42 "] if texts is None else texts,
             "rec_scores": [0.97] if scores is None else scores,
             "rec_polys": [[[-1, 2], [50, 2], [50, 20], [-1, 20]]] if polygons is None else polygons}]


def invoice_prediction(first_polygon=None):
    return prediction(texts=["ACME Office Supplies", "Invoice 42", "TOTAL 1234.56"],
                      scores=[0.97, 0.97, 0.97],
                      polygons=[first_polygon or [[0, 2], [50, 2], [50, 20], [0, 20]],
                                [[0, 25], [50, 25], [50, 35], [0, 35]],
                                [[0, 40], [50, 40], [50, 50], [0, 50]]])


def test_normalizes_native_arrays_and_clamps_coordinates() -> None:
    result = normalize_prediction(prediction(), 40, 30)
    assert result == [{"text": "Invoice 42", "confidence": 0.97,
                       "box": [[0.0, 2.0], [40.0, 2.0], [40.0, 20.0], [0.0, 20.0]]}]


@pytest.mark.parametrize("value", [
    prediction(scores=[]),
    prediction(polygons=[[[0, 0], [1, 1]]]),
    prediction(polygons=[[[0, 0], [1, 0], [1, float("nan")], [0, 1]]]),
    prediction(texts=["x" * 2001]),
])
def test_rejects_malformed_or_excessive_native_output(value) -> None:
    with pytest.raises(EngineUnavailable):
        normalize_prediction(value, 40, 30)


def test_converts_rgb_input_to_paddle_bgr_convention() -> None:
    class Model:
        def predict(self, array):
            assert array[0, 0].tolist() == [3, 2, 1]
            assert array.flags["C_CONTIGUOUS"]
            return invoice_prediction()
    rgb = np.full((80, 100, 3), 255, dtype=np.uint8)
    rgb[0, 0] = [1, 2, 3]
    assert recognize(Model(), rgb)[0]["text"] == "ACME Office Supplies"


def scan() -> np.ndarray:
    image = Image.new("RGB", (400, 200), "white")
    draw = ImageDraw.Draw(image)
    draw.text((20, 20), "INVOICE 42", fill="black")
    draw.text((20, 60), "TOTAL 1234.56", fill="black")
    return np.asarray(image)


class SequenceModel:
    def __init__(self, responses):
        self.responses = iter(responses)
        self.images = []

    def predict(self, image):
        self.images.append(image.copy())
        return next(self.responses)


def test_readable_text_requires_only_one_native_pass() -> None:
    model = SequenceModel([invoice_prediction()])
    assert recognize(model, scan())[1]["text"] == "Invoice 42"
    assert len(model.images) == 1


def test_enhances_faint_small_text_and_maps_scaled_coordinates() -> None:
    rgb = np.full((200, 400, 3), 220, dtype=np.uint8)
    rgb[20:30, 20:300] = 210
    model = SequenceModel([[], invoice_prediction([[40, 40], [600, 40], [600, 60], [40, 60]])])
    lines = recognize(model, rgb)
    assert len(model.images) == 2
    assert model.images[1].shape == (400, 800, 3)
    assert model.images[1].min() == 0
    assert model.images[1].max() == 255
    assert lines[0]["box"] == [[20, 20], [300, 20], [300, 30], [20, 30]]


@pytest.mark.parametrize("turns, expected", [
    (1, [[380, 10], [380, 50], [370, 50], [370, 10]]),
    (2, [[390, 180], [350, 180], [350, 170], [390, 170]]),
    (3, [[20, 190], [20, 150], [30, 150], [30, 190]]),
])
def test_rotated_retries_restore_original_image_coordinates(monkeypatch, turns, expected) -> None:
    import worker.engine as engine

    monkeypatch.setattr(engine, "_retry_rotations", lambda *_: (turns, (turns + 2) % 4))
    model = SequenceModel([[], invoice_prediction([[20, 40], [100, 40], [100, 60], [20, 60]])])
    lines = recognize(model, scan())
    assert len(model.images) == 2
    assert lines[0]["box"] == expected
    assert all(0 <= x <= 400 and 0 <= y <= 200 for x, y in lines[0]["box"])


def test_does_not_replace_better_primary_text_with_low_confidence_noise() -> None:
    model = SequenceModel([prediction(texts=["Invoice 42"], scores=[0.98]),
                           prediction(texts=["noise" * 30], scores=[0.1]), []])
    assert recognize(model, scan())[0]["text"] == "Invoice 42"
    assert len(model.images) == 3


def test_long_confident_merchant_heading_still_retries_for_invoice_fields() -> None:
    model = SequenceModel([prediction(texts=["The Very Long Merchant Corporation Office Supply Department"], scores=[0.99]),
                           invoice_prediction()])
    lines = recognize(model, scan())
    assert [line["text"] for line in lines] == ["ACME Office Supplies", "Invoice 42", "TOTAL 1234.56"]
    assert len(model.images) == 2


def test_retry_failure_preserves_usable_primary_text() -> None:
    model = SequenceModel([prediction(texts=["Invoice 42"]), [{"error": "retry failed"}]])
    assert recognize(model, scan())[0]["text"] == "Invoice 42"
    assert len(model.images) == 2


def test_all_failed_retries_return_empty_with_three_pass_limit() -> None:
    model = SequenceModel([[], [], []])
    assert recognize(model, scan()) == []
    assert len(model.images) == 3


def test_uniform_blank_images_never_invoke_native_model() -> None:
    model = SequenceModel([])
    for color in (0, 127, 255):
        assert recognize(model, np.full((200, 400, 3), color, dtype=np.uint8)) == []
    assert model.images == []


@pytest.mark.parametrize("image", [np.empty((0, 20, 3), dtype=np.uint8),
                                    np.zeros((20, 20), dtype=np.uint8),
                                    np.zeros((20, 20, 3), dtype=float)])
def test_invalid_images_never_invoke_native_model(image) -> None:
    model = SequenceModel([])
    with pytest.raises(EngineUnavailable, match="image is malformed"):
        recognize(model, image)
    assert model.images == []


def test_does_not_start_retry_without_time_to_finish(monkeypatch) -> None:
    import worker.engine as engine

    times = iter([0, 60, 60])
    monkeypatch.setattr(engine, "monotonic", lambda: next(times))
    model = SequenceModel([[]])
    assert recognize(model, scan(), timeout_seconds=85) == []
    assert len(model.images) == 1


def test_enlarged_retry_budget_preserves_slow_primary_result(monkeypatch) -> None:
    import worker.engine as engine

    times = iter([0, 20, 20])
    monkeypatch.setattr(engine, "monotonic", lambda: next(times))
    model = SequenceModel([prediction(texts=["Invoice 42"])])
    # Enlarging 400x200 to 800x400 means 4x the pixels. Even with 65 seconds
    # remaining, another pass estimated at 80 seconds must not be started.
    assert recognize(model, scan(), timeout_seconds=85)[0]["text"] == "Invoice 42"
    assert len(model.images) == 1


def test_retry_estimate_keeps_the_slowest_observed_pixel_cost(monkeypatch) -> None:
    import worker.engine as engine

    times = iter([0, 1, 1, 1, 2, 2])
    monkeypatch.setattr(engine, "monotonic", lambda: next(times))
    model = SequenceModel([prediction(texts=["Invoice 42"]), []])
    assert recognize(model, scan(), timeout_seconds=8)[0]["text"] == "Invoice 42"
    assert len(model.images) == 2


def test_weak_vertical_boxes_select_sideways_retry_pair() -> None:
    from worker.engine import _retry_rotations

    lines = normalize_prediction(prediction(polygons=[[[10, 10], [20, 10], [20, 100], [10, 100]]]), 400, 200)
    assert _retry_rotations(scan(), lines) == (1, 3)


@pytest.mark.parametrize("turns, expected", [(0, (0, 2)), (1, (1, 3)), (2, (0, 2)), (3, (1, 3))])
def test_empty_detection_uses_printed_text_direction_for_retries(turns, expected) -> None:
    from worker.engine import _retry_rotations

    image = Image.new("RGB", (400, 200), "white")
    draw = ImageDraw.Draw(image)
    for row, text in enumerate(["INVOICE 123456", "DATE NOVEMBER 02 2026", "CUSTOMER ACCOUNT 00042",
                                "PAPER 20 BOXES 1,200.00", "TOTAL DUE 1,736.00"]):
        draw.text((20, 20 + row * 30), text, fill=(215, 215, 215))
    assert _retry_rotations(np.rot90(np.asarray(image), turns), []) == expected


@pytest.mark.parametrize("value", [[{"error": "native preprocessing failed"}],
                                  prediction(texts=[None]), prediction(scores=[None]),
                                  [{"rec_texts": None}], None,
                                  prediction(polygons=["invalid-polygon"])])
def test_rejects_native_errors_instead_of_reporting_no_text(value) -> None:
    with pytest.raises(EngineUnavailable):
        normalize_prediction(value, 40, 30)


def test_serving_requires_preprovisioned_weights_without_importing_paddle(tmp_path: Path) -> None:
    with pytest.raises(EngineUnavailable, match="download-models"):
        load_model(Settings(model_dir=tmp_path))


def test_production_requires_private_token(monkeypatch) -> None:
    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.delenv("PADDLEOCR_TOKEN", raising=False)
    with pytest.raises(ValueError, match="32 characters"):
        Settings.from_environment()
