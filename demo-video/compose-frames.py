#!/usr/bin/env python3
"""Compose TapeReceipt demo-video frames (PIL, 1920x1080).
F1: title card (navy, title + tagline + live URL).
F8: close card (links: live app + GitHub + TapeRelay/X Layer credit).
Shots are 3840x2160 (2x supersampled); they are downscaled to 1920x1080
by the build script's PAD filter — no cropping needed.
Usage: python3 compose-frames.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

D = os.path.expanduser("~/workspace/okx-tapeout-hackathon/demo-video")
FR = os.path.join(D, "frames")
os.makedirs(FR, exist_ok=True)

NAVY = (13, 27, 62)
AMBER = (217, 119, 6)
WHITE = (255, 255, 255)
MUTED = (180, 190, 210)
W, H = 1920, 1080


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    for p in (f"/usr/share/fonts/truetype/dejavu/{name}",
              f"/usr/share/fonts/dejavu/{name}"):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", size)


def card(path, lines):
    img = Image.new("RGB", (W, H), NAVY)
    dr = ImageDraw.Draw(img)
    dr.rectangle([0, H - 26, W, H], fill=AMBER)
    y = 300
    for text, size, color, bold in lines:
        f = font(size, bold)
        bb = dr.textbbox((0, 0), text, font=f)
        dr.text(((W - (bb[2] - bb[0])) / 2, y), text, font=f, fill=color)
        y += (bb[3] - bb[1]) + 34
    img.save(path)
    print("wrote", path)


card(os.path.join(FR, "F1-title.png"), [
    ("TapeReceipt", 150, WHITE, True),
    ("Every AI-agent promise, in writing,", 54, MUTED, False),
    ("verifiable by a stranger.", 54, MUTED, False),
    ("tapereceipt-ipan12.vercel.app", 44, AMBER, True),
])

card(os.path.join(FR, "F8-close.png"), [
    ("Try it live", 110, WHITE, True),
    ("tapereceipt-ipan12.vercel.app", 58, AMBER, True),
    ("Source: github.com/Ipan8/tapereceipt", 48, MUTED, False),
    ("Transport: TapeRelay  ·  Chain: X Layer", 48, MUTED, False),
])
print("DONE")
