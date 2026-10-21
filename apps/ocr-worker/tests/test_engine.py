from pathlib import Path

import numpy as np
import pytest

from worker.config import Settings
from worker.engine import EngineUnavailable, normalize_prediction, recognize, load_model


def prediction(texts=None, scores=None, polygons=None):
    return [{"rec_texts": [" Invoice 42 "] if texts is None else texts,
             "rec_scores": [0.97] if scores is None else scores,
             "rec_polys": [[[-1, 2], [50, 2], [50, 20], [-1, 20]]] if polygons is None else polygons}]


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
            return []
    assert recognize(Model(), np.array([[[1, 2, 3]]], dtype=np.uint8)) == []


def test_serving_requires_preprovisioned_weights_without_importing_paddle(tmp_path: Path) -> None:
    with pytest.raises(EngineUnavailable, match="download-models"):
        load_model(Settings(model_dir=tmp_path))


def test_production_requires_private_token(monkeypatch) -> None:
    monkeypatch.setenv("NODE_ENV", "production")
    monkeypatch.delenv("PADDLEOCR_TOKEN", raising=False)
    with pytest.raises(ValueError, match="32 characters"):
        Settings.from_environment()
