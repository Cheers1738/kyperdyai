from __future__ import annotations

import os
import re
import tempfile
import subprocess
from pathlib import Path
from typing import Literal

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel
from pydub import AudioSegment
from cosyvoice import CosyVoice

MODEL_DIR = Path(os.getenv("COSYVOICE_MODEL_DIR", "/models"))

app = FastAPI()
cosyvoice: CosyVoice | None = None


class TTSRequest(BaseModel):
    text: str
    quality: Literal["hq", "lq"] = "hq"
    format: Literal["mp3"] = "mp3"
    narrator: Literal["klaus", "cooper"] | None = None


@app.on_event("startup")
def load_model() -> None:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    global cosyvoice
    cosyvoice = CosyVoice(str(MODEL_DIR))


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/tts")
def tts(payload: TTSRequest):
    if cosyvoice is None:
        raise HTTPException(status_code=503, detail="Model not loaded")
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text is empty")

    chunks = split_text(payload.text)
    combined_audio = AudioSegment.silent(duration=0)

    for chunk in chunks:
        wav, sr = cosyvoice.tts(chunk)
        audio = np.array(wav, dtype=np.float32)
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            sf.write(tmp.name, audio, sr)
            segment = AudioSegment.from_wav(tmp.name)
            combined_audio += segment

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as output_wav:
        combined_audio.export(output_wav.name, format="wav")
        output_mp3_path = f"{output_wav.name}.mp3"
        subprocess.run([
            "ffmpeg",
            "-y",
            "-i",
            output_wav.name,
            "-codec:a",
            "libmp3lame",
            "-q:a",
            "2",
            output_mp3_path
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        with open(output_mp3_path, "rb") as f:
            data = f.read()

    return Response(content=data, media_type=\"audio/mpeg\")


def split_text(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?…])\s+", text.strip())
    return [part.strip() for part in parts if part.strip()]
