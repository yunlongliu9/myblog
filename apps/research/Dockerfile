FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    useradd --system --user-group --uid 10001 reader && install -d -o reader -g reader /data
COPY *.py ./
COPY static ./static
COPY templates ./templates
USER reader
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "from urllib.request import urlopen; urlopen('http://127.0.0.1:3000/research/health',timeout=3)"
CMD ["python", "server.py"]
