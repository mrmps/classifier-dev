FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76
WORKDIR /srv
ENV TIKTOKEN_CACHE_DIR=/srv/tokens
COPY requirements.txt media-requirements.txt ./
RUN pip install --only-binary=:all: --no-cache-dir -r requirements.txt && python -c 'import tiktoken; tiktoken.get_encoding("cl100k_base")'
COPY server.py media.py events.py grounding.py ranker.py ranker.json ./
USER 65534
EXPOSE 8080
CMD ["python","-m","uvicorn","server:app","--host","0.0.0.0","--port","8080","--no-access-log"]
