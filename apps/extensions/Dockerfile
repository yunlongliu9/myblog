FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SHELF_DATA=/data \
    HF_HOME=/data/models HF_HUB_DISABLE_XET=1 HF_HUB_DISABLE_TELEMETRY=1
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libgomp1 poppler-utils tesseract-ocr tesseract-ocr-chi-sim \
    tesseract-ocr-deu tesseract-ocr-eng && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home shelf && mkdir /data && chown shelf:shelf /data
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY web/ ./web/
USER shelf
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3000/health',timeout=3)"
CMD ["python", "server.py"]
