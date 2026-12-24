"""The record player's music: trim, level and encode the downloaded recordings (see CREDITS.md for where each comes from).
   blender -b --factory-startup --python records_audio.py -- <src_dir> <out_dir> id=file [id=file ...]
Blender's own audio library (aud, ffmpeg inside) does the decoding and the MP3 encoding, so nothing else needs installing.
For each file:
  - silence trimmed at both ends (below -50 dBFS over 20 ms), with 0.25 s kept before the first note and 1 s after the last;
  - a 20 ms fade in and a 1 s fade out (no click at the start or end);
  - levelled to the same loudness: gated RMS over 400 ms blocks (BS.1770's gating, without its K-filter), aiming at
    TARGET dB, then lowered if needed so no peak goes over -1 dBFS;
  - 44.1 kHz stereo MP3 at the highest constant bitrate from 96 to 128 kbit/s that keeps the file near 3 MB (80 for the longest).
Prints one JSON line per file: seconds, loudness before / after, peak, gain, bitrate, bytes."""
import aud, sys, os, json, math
import numpy as np

TARGET = -23.5      # dB, gated RMS: quiet enough for a bedroom at night; low enough that the quietest-peaked recordings reach it too (all within ~0.5 dB)
PEAK = 10 ** (-1 / 20)
RATE = 44100

def gated_rms(x, rate):
    blk, hop = int(.4 * rate), int(.1 * rate); m = x.mean(axis=1) if x.ndim > 1 else x
    if len(m) < blk: return 20 * math.log10(max(1e-9, float(np.sqrt((m ** 2).mean()))))
    sq = np.cumsum(np.concatenate([[0.0], (x ** 2).mean(axis=1) if x.ndim > 1 else x ** 2]))
    starts = np.arange(0, len(m) - blk, hop); p = (sq[starts + blk] - sq[starts]) / blk
    L = 10 * np.log10(np.maximum(p, 1e-12)); p = p[L > -70]
    if not len(p): return -70.0
    rel = 10 * math.log10(p.mean()) - 10; L2 = 10 * np.log10(p); p = p[L2 > rel]
    return 10 * math.log10(p.mean())

def trim(x, rate):
    thr = 10 ** (-50 / 20); w = int(.02 * rate); a = np.abs(x).max(axis=1)
    n = len(a) // w; env = a[:n * w].reshape(n, w).max(axis=1); on = np.nonzero(env > thr)[0]
    if not len(on): return x
    s = max(0, on[0] * w - int(.25 * rate)); e = min(len(x), (on[-1] + 1) * w + int(1.0 * rate))
    return x[s:e]

def process(src, dst):
    snd = aud.Sound(src).resample(RATE, True)
    x = snd.data().astype(np.float64)
    if x.ndim == 1: x = x[:, None]
    if x.shape[1] == 1: x = np.repeat(x, 2, axis=1)
    x = x[:, :2]
    before = gated_rms(x, RATE); x = trim(x, RATE)
    fi, fo = int(.02 * RATE), int(1.0 * RATE)
    x[:fi] *= np.linspace(0, 1, fi)[:, None]; x[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 2
    L = gated_rms(x, RATE); g = 10 ** ((TARGET - L) / 20); pk = float(np.abs(x).max())
    if pk * g > PEAK: g = PEAK / pk
    x = (x * g).astype(np.float32)
    secs = len(x) / RATE
    kbps = int(max(80, min(128, math.floor(3.05e6 * 8 / secs / 1000 / 16) * 16)))
    if kbps < 96 and secs < 280: kbps = 96
    aud.Sound.buffer(x, RATE).write(dst, rate=RATE, channels=aud.CHANNELS_STEREO, format=aud.FORMAT_S16, container=aud.CONTAINER_MP3, codec=aud.CODEC_MP3, bitrate=kbps * 1000)
    return dict(seconds=round(secs, 2), loud_before=round(before, 1), loud_after=round(gated_rms(x.astype(np.float64), RATE), 1), peak_db=round(20 * math.log10(float(np.abs(x).max()) + 1e-12), 1), gain_db=round(20 * math.log10(g), 1), kbps=kbps, bytes=os.path.getsize(dst))

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]; os.makedirs(OUT, exist_ok=True)
for pair in argv[2:]:
    rid, f = pair.split('=', 1)
    r = process(os.path.join(SRC, f), os.path.join(OUT, rid + '.mp3')); r['id'] = rid
    print('RECORD ' + json.dumps(r), flush=True)
