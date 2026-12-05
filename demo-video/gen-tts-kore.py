#!/usr/bin/env python3
"""TapeReceipt demo narration with Gemini TTS voice Kore (same recipe as HSK v3
and Reactive v3, which Ivan called natural). Reads segments from
narration.txt (split on ===), one Gemini TTS call per segment, PCM 24kHz
mono -> WAV -> MP3 (128k) into audio/segNN.mp3.
Key from ~/workspace/gemini-api/.env (never printed). Proxy 127.0.0.1:18082.
Retries each segment up to 3x (egress is flaky some evenings).
Usage: python3 gen-tts-kore.py
"""
import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import wave

D = os.path.expanduser("~/workspace/okx-tapeout-hackathon/demo-video")
AUD = os.path.join(D, "audio")
ENV_FILE = "/home/hatch/workspace/gemini-api/.env"
PROXY = "http://127.0.0.1:18082"
URL = ("https://generativelanguage.googleapis.com/v1beta/models/"
       "gemini-2.5-flash-preview-tts:generateContent")

key = None
with open(ENV_FILE) as f:
    for line in f:
        m = re.match(r"\s*GEMINI_API_KEY\s*=\s*(\S+)\s*$", line)
        if m:
            key = m.group(1)
if not key:
    print("GEMINI_API_KEY not found", file=sys.stderr)
    sys.exit(1)

os.makedirs(AUD, exist_ok=True)

text = open(os.path.join(D, "narration.txt")).read()
segs = [s.strip() for s in text.split("===") if s.strip()]
print(f"{len(segs)} segments")

opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({"https": PROXY, "http": PROXY}))

def tts_kore(seg_text):
    body = json.dumps({
        "contents": [{"parts": [{"text": seg_text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Kore"}}
            },
        },
    }).encode()
    body_file = "/tmp/tts-body-tapeout.json"
    out_file = "/tmp/tts-tapeout.json"
    with open(body_file, "wb") as f:
        f.write(body)
    # curl, not urllib: urllib hits IncompleteRead on this egress proxy;
    # curl --retry-all-errors completes the same call (verified live).
    r = subprocess.run(["curl", "-s", "-m", "180", "--retry", "3",
                        "--retry-delay", "10", "--retry-all-errors",
                        "-x", PROXY,
                        "-H", "Content-Type: application/json",
                        "-H", "x-goog-api-key: " + key,
                        "-d", "@" + body_file, URL, "-o", out_file,
                        "-w", "%{http_code}"],
                       capture_output=True, text=True)
    if r.returncode != 0 or r.stdout.strip() != "200":
        raise RuntimeError(f"curl http={r.stdout.strip()} rc={r.returncode} "
                           f"err={r.stderr[-300:]}")
    payload = json.load(open(out_file))
    for cand in payload.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            if "inlineData" in part:
                return base64.b64decode(part["inlineData"]["data"])
    raise RuntimeError("no audio in response: " + json.dumps(payload)[:400])

for i, seg in enumerate(segs, 1):
    out_mp3 = os.path.join(AUD, f"seg{i:02d}.mp3")
    out_wav = os.path.join(AUD, f"seg{i:02d}.kore.wav")
    print(f"seg{i:02d} ({len(seg)} chars)...", flush=True)
    pcm = None
    for attempt in range(1, 4):
        try:
            pcm = tts_kore(seg)
            break
        except Exception as e:
            print(f"  attempt {attempt} failed: {e}")
            if attempt == 3:
                raise
            time.sleep(20)
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(pcm)
    dur = len(pcm) / 2 / 24000
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", out_wav,
                        "-codec:a", "libmp3lame", "-b:a", "128k", out_mp3],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print("ffmpeg fail:", r.stderr[-500:], file=sys.stderr)
        sys.exit(1)
    print(f"  seg{i:02d} saved {os.path.getsize(out_mp3)} bytes, {dur:.1f}s")

print("DONE — all segments recorded with Kore")
