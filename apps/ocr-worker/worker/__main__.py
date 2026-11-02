from __future__ import annotations

import argparse
import os

from .config import Settings


def main() -> None:
    parser = argparse.ArgumentParser(description="Quanby Computerized Accounting System private PaddleOCR worker")
    model_options = parser.add_mutually_exclusive_group()
    model_options.add_argument("--download-models", action="store_true", help="Provision official model weights, then exit")
    model_options.add_argument("--ensure-models", action="store_true", help="Provision missing official model weights, then exit")
    model_options.add_argument("--check-models", action="store_true", help="Validate installed model files without downloading or loading them, then exit")
    args = parser.parse_args()
    settings = Settings.from_environment()
    if args.check_models:
        from .engine import _validate_local_models

        _validate_local_models(settings)
        print("PaddleOCR models are ready in the local cache.")
        return
    if args.download_models or args.ensure_models:
        from .engine import EngineUnavailable, _validate_local_models, load_model

        if args.ensure_models:
            try:
                _validate_local_models(settings)
            except EngineUnavailable:
                pass
            else:
                print("PaddleOCR models are already ready in the local cache.")
                return

        settings.model_dir.mkdir(parents=True, exist_ok=True)
        load_model(settings, download=True)
        _validate_local_models(settings)
        print("PaddleOCR models are ready in the local cache.")
        return
    import uvicorn
    from .app import create_app

    uvicorn.run(create_app(settings), host=os.environ.get("PADDLEOCR_HOST", "127.0.0.1"), port=int(os.environ.get("PADDLEOCR_PORT", "8001")), workers=1, access_log=False)


if __name__ == "__main__":
    main()
