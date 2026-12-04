/*! pixelpets — Copyright (c) 2026 JOhnsonKC201 (MIT). See licenses/pixelpets.txt.
 * Breed voices, barking and panting from v0.3.0 src/audio.js
 * (88245a86c182ee79ef0cf999230d9d8c7d4660d5), adapted to the pet audio channel.
 */
import { DOG_PATTERN_BUILD } from "./dog-sprite.js";

const DOG_VOICE = {
  toy: { pitch: 1.62, dur: 0.72, gain: 0.8, nasal: 1.25 },
  brachy: { pitch: 1.28, dur: 0.8, gain: 0.9, nasal: 0.78, snort: 1 },
  dwarf: { pitch: 1.26, dur: 0.86, gain: 0.95 },
  longdog: { pitch: 1.18, dur: 0.92, gain: 0.95 },
  spitz: { pitch: 1.14, dur: 0.84, gain: 1.0, nasal: 1.12 },
  poodle: { pitch: 1.1, dur: 0.9, gain: 0.92 },
  collie: { pitch: 1.04, dur: 0.94, gain: 1.0 },
  merledog: { pitch: 1.0, dur: 0.96, gain: 1.0 },
  hound: { pitch: 0.94, dur: 1.22, gain: 1.05, bay: 1 },
  spotted: { pitch: 0.94, dur: 1.0, gain: 1.0 },
  retriever: { pitch: 0.88, dur: 1.05, gain: 1.05 },
  labrador: { pitch: 0.86, dur: 1.05, gain: 1.05 },
  working: { pitch: 0.82, dur: 1.08, gain: 1.1 },
  shepherd: { pitch: 0.78, dur: 1.1, gain: 1.12 },
};

function dogVoiceFor(coat) {
  const voice = DOG_VOICE[DOG_PATTERN_BUILD[coat]];
  return {
    ...voice,
    pitch: voice.pitch * (1 + (((coat * 37) % 7) - 3) * 0.012),
  };
}

const noiseBuffers = new WeakMap();

function noiseSource(ac) {
  let buffer = noiseBuffers.get(ac);
  if (!buffer) {
    buffer = ac.createBuffer(
      1,
      Math.max(1, Math.floor(ac.sampleRate * 0.5)),
      ac.sampleRate,
    );
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ac, buffer);
  }
  const source = ac.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  return source;
}

function barkOnce(ac, master, v, t0, strength) {
  const dur = (0.15 + Math.random() * 0.05) * v.dur * (v.bay ? 2.4 : 1);
  const p = v.pitch * (0.96 + Math.random() * 0.08);
  const trash = [];
  const g = ac.createGain();
  g.connect(master);
  trash.push(g);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(
    0.19 * (v.gain || 1) * strength,
    t0 + 0.008,
  ); // hard attack
  if (v.bay)
    g.gain.setValueAtTime(0.15 * (v.gain || 1) * strength, t0 + dur * 0.45); // hounds hold the note
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  // voiced body: falls away fast (a bark is a downward chirp, not a held vowel)
  const o = ac.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(320 * p, t0);
  o.frequency.exponentialRampToValueAtTime(
    190 * p,
    t0 + dur * (v.bay ? 0.8 : 0.35),
  );
  const sub = ac.createOscillator();
  sub.type = "sine";
  sub.frequency.setValueAtTime(160 * p, t0);
  sub.frequency.exponentialRampToValueAtTime(96 * p, t0 + dur * 0.4);
  const subG = ac.createGain();
  subG.gain.value = 0.4;
  trash.push(subG);

  // the mouth: opens instantly on "w", clamps shut on "f"
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 1.2;
  trash.push(lp);
  lp.frequency.setValueAtTime(2600 * (v.nasal || 1), t0);
  lp.frequency.exponentialRampToValueAtTime(620 * (v.nasal || 1), t0 + dur);
  const fmt = ac.createBiquadFilter();
  fmt.type = "peaking";
  fmt.Q.value = 1.8;
  fmt.gain.value = 8;
  trash.push(fmt);
  fmt.frequency.setValueAtTime(900 * p * (v.nasal || 1), t0);
  fmt.frequency.linearRampToValueAtTime(520 * p * (v.nasal || 1), t0 + dur);

  // the transient: a burst of air, gone in 40ms. This is what makes it read as a
  // bark rather than a synth note.
  const n = noiseSource(ac);
  const nf = ac.createBiquadFilter();
  nf.type = "bandpass";
  nf.frequency.value = 1500 * (v.nasal || 1);
  nf.Q.value = 0.7;
  trash.push(nf);
  const nG = ac.createGain();
  trash.push(nG);
  nG.gain.setValueAtTime(0.0001, t0);
  nG.gain.exponentialRampToValueAtTime(
    0.13 * strength * (v.snort ? 1.7 : 1),
    t0 + 0.006,
  );
  nG.gain.exponentialRampToValueAtTime(0.0001, t0 + (v.snort ? 0.09 : 0.045));

  o.connect(lp);
  sub.connect(subG);
  subG.connect(lp);
  lp.connect(fmt);
  fmt.connect(g);
  n.connect(nf);
  nf.connect(nG);
  nG.connect(g);
  o.start(t0);
  sub.start(t0);
  n.start(t0);
  const end = t0 + dur + 0.05;
  o.stop(end);
  sub.stop(end);
  n.stop(end);
  o.onended = () => {
    for (const x of trash) {
      try {
        x.disconnect();
      } catch (e) {
        /* ignore */
      }
    }
  };
}

export function playBark(ac, master, coat) {
  const v = dogVoiceFor(coat),
    t0 = ac.currentTime;
  const small = v.pitch > 1.15;
  const n = v.bay
    ? 1
    : small
      ? Math.random() < 0.5
        ? 3
        : 2
      : Math.random() < 0.65
        ? 1
        : 2;
  for (let i = 0; i < n; i++)
    barkOnce(
      ac,
      master,
      v,
      t0 + i * (0.15 + Math.random() * 0.05) * v.dur,
      i === 0 ? 1 : 0.82,
    );
}

export function startPant(ac, master, coat) {
  const v = dogVoiceFor(coat);
  const n = noiseSource(ac);
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1150 * (v.nasal || 1);
  bp.Q.value = 0.55;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(0.0001, ac.currentTime);
  amp.gain.setTargetAtTime(0.03 * (v.gain || 1), ac.currentTime, 0.3);
  // the pant rhythm: ~2.6 breaths/sec for a small dog, slower for a big one
  const lfo = ac.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 3.1 / v.dur;
  const lfoGain = ac.createGain();
  lfoGain.gain.value = 0.026;
  lfo.connect(lfoGain);
  lfoGain.connect(amp.gain);
  // a soft voiced hum under the breath so it is a dog panting, not just hiss
  const hum = ac.createOscillator();
  hum.type = "triangle";
  hum.frequency.value = 150 * v.pitch;
  const humG = ac.createGain();
  humG.gain.value = 0.012;
  n.connect(bp);
  bp.connect(amp);
  hum.connect(humG);
  humG.connect(amp);
  amp.connect(master);
  n.start();
  lfo.start();
  hum.start();
  return {
    amp,
    sources: [n, lfo, hum],
    nodes: [n, bp, amp, lfo, lfoGain, hum, humG],
  };
}
