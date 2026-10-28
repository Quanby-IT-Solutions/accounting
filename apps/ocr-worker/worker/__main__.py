from __future__ import annotations

import argparse
import os

from .config import Settings


def main() -> None:
    parser = argparse.ArgumentParser(description="Quanby Computerized Accounting System private PaddleOCR worker")
    parser.add_argument("--download-models", action="store_true", help="Provision official model weights, then exit")
    args = parser.parse_args()
    settings = Settings.from_environment()
    if args.download_models:
        from .engine import load_model

        settings.model_dir.mkdir(parents=True, exist_ok=True)
        load_model(settings, download=True)
        print("PaddleOCR models are ready in the local cache.")
        return
    import uvicorn
    from .app import create_app

    uvicorn.run(create_app(settings), host=os.environ.get("PADDLEOCR_HOST", "127.0.0.1"), port=int(os.environ.get("PADDLEOCR_PORT", "8001")), workers=1, access_log=False)


if __name__ == "__main__":
    main()
