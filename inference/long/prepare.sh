#!/usr/bin/env bash
# Build the Linux runtime on the host so containers can cold-start offline.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p bundle/model
export TIKTOKEN_CACHE_DIR="$PWD/bundle/tiktoken"
uv run --no-project --python 3.12 --with-requirements requirements.txt python - <<'PY'
from pathlib import Path
import shutil
from huggingface_hub import hf_hub_download
import tiktoken
from selector import REPO, REVISION

for name in ("model.safetensors", "tokenizer.json"):
    shutil.copyfile(hf_hub_download(REPO, name, revision=REVISION), Path("bundle/model") / name)
tiktoken.get_encoding("cl100k_base")
PY
uv pip install --python-version 3.12 --python-platform x86_64-unknown-linux-gnu \
  --only-binary :all: --target bundle/packages -r requirements.txt
chmod -R a+rX bundle
npm ci --prefix edge --ignore-scripts
