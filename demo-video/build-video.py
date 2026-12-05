#!/usr/bin/env python3
"""Assemble the TapeReceipt demo video.
Still durations are derived from the narration audio (no atempo stretching):
each narration segment's duration is split across its visuals.
Final encode: libx264 CRF 18, preset slow, 1920x1080/30fps, yuv420p,
AAC 128k, +faststart. Fade in/out 0.4s.
Usage: python3 build-video.py
"""
import os
import subprocess
import sys

D = os.path.expanduser("~/workspace/okx-tapeout-hackathon/demo-video")
WORK = os.path.join(D, "build")
os.makedirs(WORK, exist_ok=True)

V = "libx264 -crf 18 -preset slow -pix_fmt yuv420p -r 30 -s 1920x1080 -an".split()
PAD = "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0D1B3E,setsar=1,fps=30,format=yuv420p"


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        print("FAILED:", " ".join(cmd), file=sys.stderr)
        print(r.stderr[-2000:], file=sys.stderr)
        sys.exit(1)
    return r


def dur(path):
    return float(run(["ffprobe", "-v", "error", "-show_entries",
                      "format=duration", "-of", "csv=p=0", path]).stdout.strip())


seg = {}
for i in range(1, 5):
    p = os.path.join(D, "audio", f"seg{i:02d}.mp3")
    if not os.path.exists(p):
        print(f"MISSING {p} - run gen-tts-kore.py first", file=sys.stderr)
        sys.exit(1)
    seg[i] = dur(p)
print("narration durations:", {k: round(v, 2) for k, v in seg.items()})

s1 = seg[1] / 2
s3q = seg[3] / 4.0
s4 = seg[4] / 2
plan = [
    ("still", "frames/F1-title.png", s1),
    ("still", "shots/01-hero.png", s1),
    ("still", "shots/02-compose.png", seg[2]),
    ("still", "shots/03-seller-quote.png", s3q),
    ("still", "shots/04-buyer-delivered.png", s3q),
    ("still", "shots/05-thread-complete.png", s3q),
    ("still", "shots/06-verify-tampered.png", s3q),
    ("still", "shots/07-onchain.png", s4),
    ("still", "frames/F8-close.png", s4),
]
total = sum(d for _, _, d in plan)
print("plan:", [(os.path.basename(s), round(d, 2)) for _, s, d in plan])
print("total video duration: %.2fs (narration total %.2fs)"
      % (total, sum(seg.values())))
if total > 180:
    print("VIDEO OVER 3 MIN — trim narration", file=sys.stderr)
    sys.exit(1)

parts = []
for idx, (kind, src, d) in enumerate(plan):
    out = os.path.join(WORK, f"part{idx:02d}.mp4")
    run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-i",
         os.path.join(D, src), "-t", f"{d:.3f}", "-vf", PAD] + V + [out])
    parts.append(out)

with open(os.path.join(WORK, "concat.txt"), "w") as f:
    for p in parts:
        f.write(f"file '{p}'\n")
video_only = os.path.join(WORK, "video-only.mp4")
run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i",
     os.path.join(WORK, "concat.txt"), "-c", "copy", video_only])

narr = os.path.join(WORK, "narration.mp3")
with open(os.path.join(WORK, "audio.txt"), "w") as f:
    for i in range(1, 5):
        f.write(f"file '{os.path.join(D, 'audio', f'seg{i:02d}.mp3')}'\n")
run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i",
     os.path.join(WORK, "audio.txt"), "-c", "copy", narr])

final = os.path.join(D, "tapereceipt-demo.mp4")
fade = f"fade=t=in:st=0:d=0.4,fade=t=out:st={total - 0.4:.3f}:d=0.4,format=yuv420p"
run(["ffmpeg", "-y", "-v", "error", "-i", video_only, "-i", narr,
     "-vf", fade, "-c:v", "libx264", "-crf", "18", "-preset", "slow",
     "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k",
     "-movflags", "+faststart", "-shortest", final])
print("FINAL:", final, os.path.getsize(final), "bytes,",
      round(dur(final), 2), "s")
print("DONE")
