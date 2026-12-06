# Render Bach's Prelude in C (BWV 846) from the music21 corpus score with
# Salamander Grand Piano V3 recorded samples (CC BY 3.0, Alexander Holm).
import sys, os, subprocess, glob, numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve
from music21 import corpus

SR = 44100
SAMP = sys.argv[1]; OUT = sys.argv[2]
NAMES = {'A':9, 'C':0, 'D#':3, 'F#':6}
cache = {}
def load(layer, name):
    key = (layer, name)
    if key in cache: return cache[key]
    d = glob.glob(f'{SAMP}/audio-samples-piano-mp3-velocity{layer}-1.0.5/package/audio/{name}v{layer}.mp3')[0]
    raw = subprocess.run(['ffmpeg','-v','quiet','-i',d,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).reshape(-1,2).copy()
    cache[key] = a; return a

def sample_for(midi):
    best=None
    for nm,pc in NAMES.items():
        for octv in range(0,9):
            m = 12*(octv+1)+pc
            if best is None or abs(m-midi) < abs(best[0]-midi): best=(m, f'{nm}{octv}')
    return best

def note_audio(midi, layer, dur):
    base, name = sample_for(midi)
    a = load(layer, name)
    ratio = 2 ** ((midi-base)/12)
    n_out = int(min(len(a)/ratio, dur*SR))
    idx = np.arange(n_out)*ratio
    out = np.empty((n_out,2), np.float32)
    for c in range(2): out[:,c] = np.interp(idx, np.arange(len(a)), a[:,c])
    rel = int(0.35*SR)
    if n_out > rel:
        out[-rel:] *= np.exp(-np.linspace(0,6,rel))[:,None]
    return out

s = corpus.parse('bach/bwv846')
events = []
for p in s.parts:
    for x in p.flatten().notes:
        for pt in x.pitches:
            events.append((float(x.offset), pt.midi, float(x.quarterLength)))
total_q = float(s.duration.quarterLength)
rng = np.random.default_rng(7)
BPM = 62
def qtime(q):
    # gentle tempo with a slowing over the last four bars
    t = q*60/BPM
    last = total_q-16
    if q > last:
        x = q-last
        t += (x**2)/(16**2)*16*60/BPM*0.35
    return t
end_t = qtime(total_q)+5.0
mix = np.zeros((int(end_t*SR)+SR, 2), np.float32)
for (off, m, ql) in events:
    bar_end = (int(off//4)+1)*4  # pedal held to end of bar
    t0 = qtime(off) + rng.normal(0, 0.006)
    t1 = qtime(min(bar_end, total_q)) + 0.12
    if off >= total_q-4: t1 = end_t-0.5
    dur = max(t1-t0, ql*60/BPM)
    beat_pos = off % 2
    vel = 0.55 + 0.1*rng.random()
    if m < 55: vel += 0.08          # bass a touch fuller
    if beat_pos == 0: vel += 0.06    # start of each figure
    layer = 4 if vel < 0.62 else 8
    a = note_audio(m, layer, dur) * (vel*1.1 if layer==4 else vel*0.75)
    pan = np.clip((m-60)/40, -0.6, 0.6)
    a[:,0] *= (1-pan*0.5); a[:,1] *= (1+pan*0.5)
    i = int(max(0,t0)*SR)
    mix[i:i+len(a)] += a[:len(mix)-i]

# soft hall: decaying noise impulse
L = int(2.4*SR)
ir = rng.standard_normal((L,2)).astype(np.float32) * np.exp(-np.linspace(0,7,L))[:,None]
ir[:int(0.01*SR)] = 0
wet = np.stack([fftconvolve(mix[:,c], ir[:,c])[:len(mix)] for c in range(2)],1)
wet *= np.max(np.abs(mix))/np.max(np.abs(wet))*0.35
out = mix*0.85 + wet
fade = int(3*SR); out[-fade:] *= np.linspace(1,0,fade)[:,None]
out = out/np.max(np.abs(out))*0.85
wavfile.write(OUT, SR, out.astype(np.float32))
print('seconds', len(out)/SR, 'events', len(events))
