FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=10001:10001 server.py .
COPY --chown=10001:10001 web ./web
USER 10001:10001
EXPOSE 3000
CMD ["python", "server.py"]
