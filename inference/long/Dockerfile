FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76
WORKDIR /srv
ENV PYTHONPATH=/srv/packages POTION_DIR=/srv/model HF_HUB_OFFLINE=1 TIKTOKEN_CACHE_DIR=/srv/tiktoken OPENBLAS_NUM_THREADS=1
COPY bundle/packages/ ./packages/
COPY bundle/model/ ./model/
COPY bundle/tiktoken/ ./tiktoken/
COPY server.py selector.py ./
USER 65534
EXPOSE 8080
CMD ["python", "-m", "uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--workers", "2"]
