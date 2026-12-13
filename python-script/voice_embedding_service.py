"""Long-running HTTP service for generating normalized speaker embeddings."""

from contextlib import asynccontextmanager
from io import BytesIO
import os
from typing import Any

import numpy as np
import soundfile as sf
import torch
import torchaudio
from fastapi import FastAPI, File, HTTPException, UploadFile

try:
    from speechbrain.inference.speaker import EncoderClassifier
except ImportError:
    from speechbrain.pretrained import EncoderClassifier  # pyright: ignore[reportMissingImports]
from speechbrain.utils.fetching import LocalStrategy


MODEL_NAME = os.getenv("VOICE_MODEL_NAME", "speechbrain/spkrec-ecapa-voxceleb")
MODEL_VERSION = os.getenv("VOICE_MODEL_VERSION", "v1")
MODEL_CACHE_DIR = os.getenv("VOICE_MODEL_CACHE_DIR", "./.cache/voice-model")
TARGET_SAMPLE_RATE = 16000
EMBEDDING_DIMENSION = 192
MIN_AUDIO_DURATION_SECONDS = float(os.getenv("VOICE_MIN_AUDIO_SECONDS", "1.0"))


def decode_audio(audio_bytes: bytes) -> tuple[np.ndarray, int]:
    """Decode an uploaded clip into finite mono samples and its source rate."""
    if not audio_bytes:
        raise ValueError("Audio file is empty")

    try:
        samples, sample_rate = sf.read(BytesIO(audio_bytes), dtype="float32", always_2d=True)
    except Exception as error:
        raise ValueError("Audio file is invalid or unsupported") from error

    if samples.size == 0 or sample_rate <= 0:
        raise ValueError("Audio file contains no samples")
    if not np.isfinite(samples).all():
        raise ValueError("Audio file contains non-finite samples")

    mono_samples = samples.mean(axis=1, dtype=np.float32)
    duration_seconds = mono_samples.size / sample_rate
    if duration_seconds < MIN_AUDIO_DURATION_SECONDS:
        raise ValueError(
            f"Audio must be at least {MIN_AUDIO_DURATION_SECONDS:g} seconds long"
        )

    return mono_samples, sample_rate


def prepare_waveform(samples: np.ndarray, sample_rate: int) -> torch.Tensor:
    """Resample validated mono samples into the model's expected tensor shape."""
    waveform = torch.from_numpy(samples).unsqueeze(0)
    if sample_rate != TARGET_SAMPLE_RATE:
        waveform = torchaudio.functional.resample(
            waveform,
            orig_freq=sample_rate,
            new_freq=TARGET_SAMPLE_RATE,
        )
    return waveform


def normalize_embedding(raw_embedding: torch.Tensor) -> list[float]:
    """Flatten and L2-normalize one model embedding."""
    embedding = raw_embedding.detach().float().cpu().reshape(-1)
    if embedding.numel() != EMBEDDING_DIMENSION:
        raise ValueError(
            f"Model returned {embedding.numel()} values; "
            f"expected {EMBEDDING_DIMENSION}"
        )

    norm = torch.linalg.vector_norm(embedding)
    if not torch.isfinite(norm) or norm <= 0:
        raise ValueError("Model returned an invalid embedding")

    normalized = embedding / norm
    return normalized.tolist()


def generate_embedding(audio_bytes: bytes, encoder: Any) -> list[float]:
    samples, sample_rate = decode_audio(audio_bytes)
    waveform = prepare_waveform(samples, sample_rate)
    with torch.no_grad():
        raw_embedding = encoder.encode_batch(waveform)
    return normalize_embedding(raw_embedding)


def load_encoder() -> Any:
    return EncoderClassifier.from_hparams(
        source=MODEL_NAME,
        savedir=MODEL_CACHE_DIR,
        local_strategy=LocalStrategy.COPY,
        run_opts={"device": os.getenv("TORCH_DEVICE", "cpu")},
    )


@asynccontextmanager
async def lifespan(application: FastAPI):
    try:
        application.state.encoder = load_encoder()
        application.state.model_error = None
    except Exception as error:
        application.state.encoder = None
        application.state.model_error = str(error)
    yield


app = FastAPI(title="Voice Embedding Service", lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    if app.state.encoder is None:
        return {"status": "unavailable", "model": MODEL_NAME}
    return {"status": "ok", "model": MODEL_NAME}


@app.post("/embed")
async def embed_audio(file: UploadFile = File(...)) -> dict[str, Any]:
    if app.state.encoder is None:
        raise HTTPException(status_code=503, detail="Embedding model is unavailable")

    try:
        embedding = generate_embedding(await file.read(), app.state.encoder)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="Embedding model failed") from error

    return {
        "embedding": embedding,
        "dimension": EMBEDDING_DIMENSION,
        "sampleRate": TARGET_SAMPLE_RATE,
        "model": {"name": MODEL_NAME, "version": MODEL_VERSION},
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "voice_embedding_service:app",
        host=os.getenv("VOICE_SERVICE_HOST", "127.0.0.1"),
        port=int(os.getenv("VOICE_SERVICE_PORT", "8001")),
    )