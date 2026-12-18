# AvyClone — image pour Hugging Face Spaces (SDK Docker, matériel gratuit « CPU basic »)
# ou tout hébergeur Docker. Pour un GPU, remplacez la ligne torch ci-dessous par :
#   RUN pip install --no-cache-dir torch
FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      libsndfile1 ffmpeg sox git \
    && rm -rf /var/lib/apt/lists/*

# utilisateur non-root (exigé par Hugging Face Spaces)
RUN useradd -m -u 1000 user
USER user
ENV PATH="/home/user/.local/bin:$PATH" \
    HF_HOME=/home/user/.cache/huggingface \
    PYTHONUNBUFFERED=1
WORKDIR /home/user/app

# PyTorch version CPU (plus légère)
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# télécharge le modèle à la construction : réveils beaucoup plus rapides
ARG QWEN_MODEL=Qwen/Qwen3-TTS-12Hz-0.6B-Base
ENV QWEN_MODEL=${QWEN_MODEL}
RUN python -c "import os; from huggingface_hub import snapshot_download; snapshot_download(os.environ['QWEN_MODEL'])"

COPY --chown=user app.py .
EXPOSE 7860
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]
