FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PADDLEOCR_MODEL_DIR=/models \
    PADDLEOCR_HOST=0.0.0.0 \
    PADDLEOCR_PORT=8001 \
    PADDLEOCR_REQUIRE_TOKEN=true

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libglib2.0-0 libgl1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 ocr && useradd --uid 10001 --gid ocr --create-home ocr \
    && mkdir -p /app /models && chown -R ocr:ocr /app /models

WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=ocr:ocr worker ./worker
USER ocr

# Prepare missing models in the persistent cache before serving. A valid cache
# skips provisioning, so subsequent starts can run offline.
# Keep this service on the private application network; publish no host port.
HEALTHCHECK --interval=15s --timeout=3s --start-period=120s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/ready', timeout=2)"
CMD ["sh", "-c", "python -m worker --ensure-models && exec python -m worker"]
