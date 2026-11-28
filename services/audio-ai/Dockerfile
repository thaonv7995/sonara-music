FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    rubberband-cli \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1
ENV NUMBA_CACHE_DIR=/tmp/numba_cache

COPY services/audio-ai/pyproject.toml ./pyproject.toml
RUN uv sync --no-dev

COPY services/audio-ai/audio_ai ./audio_ai
CMD ["uv", "run", "python", "-m", "audio_ai.worker"]
