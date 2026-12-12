"""Paroles d'une vidéo, en local et sans coût (2026-12-12).
Usage : python paroles.py son.wav   (mono, 16 kHz, 16 bits)
Mêmes modèles que rea-video (Silero pour découper, SenseVoice pour lire : réglé sur l'anglais,
pas de français). Réponse : [{"debut": s, "fin": s, "texte": "..."}] en JSON.
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np
import sherpa_onnx

M = Path.home() / ".cache/rea-video/models"
SV = M / "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17"

with wave.open(sys.argv[1]) as w:
    son = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
cfg = sherpa_onnx.VadModelConfig()
cfg.silero_vad.model = str(M / "silero_vad.onnx")
cfg.silero_vad.min_silence_duration = 0.25
cfg.silero_vad.max_speech_duration = 8
cfg.sample_rate = 16000
vad = sherpa_onnx.VoiceActivityDetector(cfg, buffer_size_in_seconds=400)
lecteur = sherpa_onnx.OfflineRecognizer.from_sense_voice(model=str(SV / "model.int8.onnx"), tokens=str(SV / "tokens.txt"), num_threads=2, use_itn=True, language="en")
out = []


def couper(r, depart, duree):
    """Un passage de parole peut durer 15 s : recoupé par phrases ou toutes les 5 s environ."""
    if len(r.text.strip()) < 4:  # musique prise pour une voix
        return
    if len(r.tokens) != len(r.timestamps):
        out.append({"debut": round(depart, 1), "fin": round(depart + duree, 1), "texte": r.text.strip()})
        return
    bloc, t0 = "", 0.0
    for mot, t in zip(r.tokens, r.timestamps):
        nouveau = mot.startswith(("\u2581", " ")) or not bloc
        if bloc and nouveau and (t - t0 >= 5 or (t - t0 >= 1.5 and bloc.rstrip()[-1:] in ".?!")):
            out.append({"debut": round(depart + t0, 1), "fin": round(depart + t, 1), "texte": bloc.strip()})
            bloc, t0 = "", t
        bloc += mot.replace("\u2581", " ")
    if bloc.strip():
        out.append({"debut": round(depart + t0, 1), "fin": round(depart + duree, 1), "texte": bloc.strip()})


def lire():
    while not vad.empty():
        s = vad.front
        flux = lecteur.create_stream()
        flux.accept_waveform(16000, s.samples)
        lecteur.decode_stream(flux)
        couper(flux.result, s.start / 16000, len(s.samples) / 16000)
        vad.pop()


for i in range(0, len(son), 512):
    vad.accept_waveform(son[i : i + 512])
    lire()
vad.flush()
lire()
print(json.dumps(out, ensure_ascii=False))
