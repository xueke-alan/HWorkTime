/*! pixelpets — Copyright (c) 2026 JOhnsonKC201 (MIT). See licenses/pixelpets.txt.
 * Cat synthesis adapted from the pinned desktop audio.js.
 */
import { PATTERN_BUILD } from "./cat-sprite.js";
import { playBark, startPant } from "./dog-audio.js";

function makeMasterClip() {
  const n = 2048,
    c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x);
  }
  return c;
}

export function createPetAudio({ enabled, coat, dog }) {
  let actx = null,
    output = null,
    master = null,
    resumePending = null;
  let active = false,
    wantLoop = false;
  let playingLoop = null,
    releasingLoop = false;
  let lastVoiceAt = -Infinity;

  function voiceFor() {
    const build = PATTERN_BUILD[coat];
    const profile =
      build === "slender"
        ? { pitch: 1.22, dur: 1.25 }
        : build === "stocky"
          ? { pitch: 0.82, dur: 0.92 }
          : build === "fluffy"
            ? { pitch: 1, dur: 1.06 }
            : { pitch: 1, dur: 1 };
    profile.pitch *= 1 + (((coat * 37) % 7) - 3) * 0.012;
    return profile;
  }

  function playMeow(ac) {
    // A real cat's "meow" = a voiced source (rich in harmonics) shaped by the mouth
    // opening and closing on a vowel. We model that: a sawtooth "voice" + a soft
    // sub-octave for body, a moving formant filter (the mouth) sweeping up into the
    // open "ee" and back down through the closing "ow", a fixed vocal peak so it reads
    // as a voice (not a bleep), gentle vibrato, and a breath of air on the onset.
    // Each call randomly picks a short "mew", a two-syllable "meow", or a drawn-out
    // "meeow" - and detunes a hair - so repeated meows vary like a real cat.
    // Still 100% synthesized; voiceFor() keeps each breed's own pitch/length.
    const v = voiceFor();
    const t0 = ac.currentTime;
    const r = Math.random();
    // Weighted toward the two AFFECTIONATE shapes. The short "mew" and the drawn-out
    // "meeow" are what a cat actually uses on the person it lives with; the flat
    // mid-length meow is closer to a demand, so it is no longer the default.
    const variant = r < 0.42 ? "mew" : r < 0.8 ? "meow" : "long";
    const dur =
      (variant === "mew" ? 0.34 : variant === "long" ? 0.78 : 0.52) * v.dur;
    const f = (hz) => hz * v.pitch * (0.97 + Math.random() * 0.06); // tiny per-call detune
    const trash = [];

    // ---- voice: harmonic-rich sawtooth + soft sine sub-octave for warmth ----
    const o = ac.createOscillator();
    o.type = "sawtooth";
    const sub = ac.createOscillator();
    sub.type = "sine";
    const p0 = f(variant === "mew" ? 470 : 360),
      pPk = f(variant === "mew" ? 700 : 600),
      pEnd = f(variant === "long" ? 300 : 350);
    o.frequency.setValueAtTime(p0, t0);
    o.frequency.linearRampToValueAtTime(pPk, t0 + dur * 0.3); // rise into the open "ee"
    if (variant === "long")
      o.frequency.linearRampToValueAtTime(pPk * 0.95, t0 + dur * 0.62); // a held wobble plateau
    o.frequency.linearRampToValueAtTime(pEnd, t0 + dur); // fall through the closing "ow"
    sub.frequency.setValueAtTime(p0 / 2, t0);
    sub.frequency.linearRampToValueAtTime(pPk / 2, t0 + dur * 0.3);
    sub.frequency.linearRampToValueAtTime(pEnd / 2, t0 + dur);
    const subG = ac.createGain();
    subG.gain.value = 0.32;
    trash.push(subG);

    // ---- vibrato (a touch faster on the drawn-out meow) ----
    const vib = ac.createOscillator();
    vib.type = "sine";
    vib.frequency.value = variant === "long" ? 11 : 7;
    const vibGain = ac.createGain();
    vibGain.gain.value = f(variant === "long" ? 11 : 6);
    trash.push(vibGain);
    vib.connect(vibGain);
    vibGain.connect(o.frequency);
    vibGain.connect(sub.frequency);

    // ---- the "mouth": a lowpass that opens then closes + a fixed vocal formant peak ----
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 1.0;
    trash.push(lp);
    lp.frequency.setValueAtTime(f(700), t0);
    lp.frequency.linearRampToValueAtTime(f(2350), t0 + dur * 0.3); // rounder, less piercing at the peak
    lp.frequency.linearRampToValueAtTime(f(900), t0 + dur);
    // Two vocal formants that GLIDE - this is what makes it read as "me-ow" rather than a
    // bleep: the mouth opens on a bright vowel (F2 high) then rounds/closes on the "ow" (F2
    // sweeps way down). F1 rises into the open "a" then settles. Modelled on real cat-meow
    // formant motion; the glide, not just fixed peaks, is the difference.
    const fmt = ac.createBiquadFilter();
    fmt.type = "peaking";
    fmt.Q.value = 2.6;
    fmt.gain.value = 7;
    trash.push(fmt);
    fmt.frequency.setValueAtTime(f(650), t0);
    fmt.frequency.linearRampToValueAtTime(f(1050), t0 + dur * 0.3); // open "a"
    fmt.frequency.linearRampToValueAtTime(f(600), t0 + dur); // round down on "ow"
    const fmt2 = ac.createBiquadFilter();
    fmt2.type = "peaking";
    fmt2.Q.value = 2.6;
    fmt2.gain.value = 6;
    trash.push(fmt2);
    fmt2.frequency.setValueAtTime(f(2450), t0);
    fmt2.frequency.linearRampToValueAtTime(f(2450), t0 + dur * 0.28); // bright open vowel, softened
    fmt2.frequency.linearRampToValueAtTime(f(950), t0 + dur); // sweep down into the closing "ow"

    // ---- amp envelope: quick attack, a tiny mid dip (the "me|ow" break), then release ----
    const amp = ac.createGain();
    trash.push(amp);
    // Gentler than it was: a 40ms attack at 0.22 reads as a demand, and this pet
    // lives on someone's desktop all day. A slower onset at a lower peak is the
    // difference between the cat asking for something and the cat saying hello.
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(0.17, t0 + 0.065);
    if (variant !== "mew") {
      amp.gain.linearRampToValueAtTime(0.1, t0 + dur * 0.46); // dip between syllables
      amp.gain.linearRampToValueAtTime(0.155, t0 + dur * 0.62); // swell back up on the "ow"
    }
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.1); // longer tail: it trails off rather than stopping

    o.connect(fmt);
    subG.connect(fmt);
    sub.connect(subG);
    fmt.connect(fmt2);
    fmt2.connect(lp);
    lp.connect(amp);
    amp.connect(master);

    // ---- a soft breath of air on the onset (the inhale before the cry) ----
    const blen = Math.max(1, (ac.sampleRate * 0.05) | 0),
      bbuf = ac.createBuffer(1, blen, ac.sampleRate),
      bd = bbuf.getChannelData(0);
    for (let i = 0; i < blen; i++)
      bd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / blen, 1.5);
    const bs = ac.createBufferSource();
    bs.buffer = bbuf;
    const bbp = ac.createBiquadFilter();
    bbp.type = "bandpass";
    bbp.frequency.value = f(1800);
    bbp.Q.value = 0.8;
    trash.push(bbp);
    const bg = ac.createGain();
    bg.gain.value = 0.05;
    trash.push(bg);
    bs.connect(bbp).connect(bg).connect(master);
    bs.start(t0);

    const stopAt = t0 + dur + 0.12;
    o.start(t0);
    sub.start(t0);
    vib.start(t0);
    o.stop(stopAt);
    sub.stop(stopAt);
    vib.stop(stopAt);
    o.onended = () => {
      for (const n of trash) {
        try {
          n.disconnect();
        } catch (e) {
          /* ignore */
        }
      }
    };
  }
  // A purr = a low carrier you can actually hear on a laptop speaker, amplitude-fluttered
  // at the ~25 Hz purr rate (that flutter IS the purr, not the pitch). We layer a sawtooth
  // fundamental + a soft detuned overtone for warmth, the flutter tremolo, and a slow
  // "breathing" swell so it never sits static - then fade in/out so it doesn't click.
  function startPurr(ac) {
    const v = voiceFor();
    const purrHz = 48 * v.pitch; // carrier: an audible low rumble (26 Hz was subsonic and buzzed on small speakers)
    const carrier = ac.createOscillator();
    carrier.type = "sawtooth";
    carrier.frequency.value = purrHz;
    const over = ac.createOscillator();
    over.type = "triangle";
    over.frequency.value = purrHz * 2; // warm overtone
    const overG = ac.createGain();
    overG.gain.value = 0.35;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 220;
    const amp = ac.createGain();
    amp.gain.setValueAtTime(0.0001, ac.currentTime);
    amp.gain.setTargetAtTime(0.045, ac.currentTime, 0.35); // fade in (no click)
    const lfo = ac.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 25; // the ~25 Hz purr flutter (amplitude tremolo)
    // The modulators sum straight into amp.gain, so at full depth from sample zero
    // they swing the param by as much as the steady state does - which made the
    // "fade in (no click)" above a no-op and started every purr at full loudness.
    // Ramp the DEPTH in alongside the carrier and the onset is genuinely soft.
    const lfoGain = ac.createGain();
    lfoGain.gain.setValueAtTime(0.0001, ac.currentTime);
    lfoGain.gain.setTargetAtTime(0.03, ac.currentTime, 0.35);
    lfo.connect(lfoGain);
    lfoGain.connect(amp.gain);
    const breath = ac.createOscillator();
    breath.type = "sine";
    breath.frequency.value = 0.5; // slow inhale/exhale swell
    const breathGain = ac.createGain();
    breathGain.gain.setValueAtTime(0.0001, ac.currentTime);
    breathGain.gain.setTargetAtTime(0.012, ac.currentTime, 0.35);
    breath.connect(breathGain);
    breathGain.connect(amp.gain);
    carrier.connect(lp);
    over.connect(overG);
    overG.connect(lp);
    lp.connect(amp);
    amp.connect(master);
    carrier.start();
    over.start();
    lfo.start();
    breath.start();
    return {
      amp,
      sources: [carrier, over, lfo, breath],
      nodes: [carrier, over, overG, lp, amp, lfo, lfoGain, breath, breathGain],
    };
  }
  function playChirp(ac) {
    const t0 = ac.currentTime,
      v = voiceFor();
    const g = ac.createGain();
    g.connect(master);
    // The trill is the pet being pleased to see you, so it gets the softest onset
    // of the three and the longest tail.
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.1, t0 + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
    const o = ac.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(760 * v.pitch, t0);
    o.frequency.linearRampToValueAtTime(1120 * v.pitch, t0 + 0.1);
    o.frequency.linearRampToValueAtTime(1260 * v.pitch, t0 + 0.26); // rises at the end (questioning chirrup)
    // the rolled "r": a fast tremolo flutter riding the amplitude envelope
    const roll = ac.createOscillator();
    roll.type = "sine";
    roll.frequency.value = 33;
    const rollAmt = ac.createGain();
    rollAmt.gain.value = 0.05;
    roll.connect(rollAmt);
    rollAmt.connect(g.gain);
    o.connect(g);
    o.start(t0);
    roll.start(t0);
    o.stop(t0 + 0.32);
    roll.stop(t0 + 0.32);
    o.onended = () => {
      try {
        g.disconnect();
        rollAmt.disconnect();
      } catch (e) {
        /* ignore */
      }
    };
  }

  function stopLoop() {
    if (!playingLoop) return;
    const { amp, sources, nodes } = playingLoop;
    playingLoop = null;
    releasingLoop = true;
    const time = actx.currentTime;
    amp.gain.cancelScheduledValues(time);
    amp.gain.setTargetAtTime(0.0001, time, 0.12);
    const stopAt = time + 0.4;
    sources[0].onended = () => {
      for (const node of nodes) node.disconnect();
      releasingLoop = false;
      syncLoop();
    };
    for (const source of sources) source.stop(stopAt);
  }

  function syncLoop() {
    if (
      wantLoop &&
      master &&
      actx?.state === "running" &&
      !playingLoop &&
      !releasingLoop
    )
      playingLoop = dog ? startPant(actx, master, coat) : startPurr(actx);
  }

  function refreshOutput() {
    if (!enabled || !active) {
      stopLoop();
      master?.disconnect();
      master = null;
    } else if (!master && actx) {
      master = actx.createGain();
      master.gain.value = 0.46;
      master.connect(output);
    }
  }

  // Call from a user gesture. Hovering by itself never opens an audio device.
  function unlock() {
    if (!enabled || !active) return;
    if (!actx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        actx = new Audio();
        output = actx.createDynamicsCompressor();
        output.threshold.value = -6;
        output.ratio.value = 12;
        output.attack.value = 0.003;
        output.release.value = 0.25;
        const clip = actx.createWaveShaper();
        clip.curve = makeMasterClip();
        clip.oversample = "2x";
        output.connect(clip);
        clip.connect(actx.destination);
        refreshOutput();
      } catch {
        actx?.close().catch(() => {});
        actx = output = master = null;
        return;
      }
    }
    if (actx.state === "running") {
      syncLoop();
    } else if (!resumePending) {
      const context = actx;
      const resume = context
        .resume()
        .then(() => {
          if (context === actx) syncLoop();
        })
        .catch(() => {});
      resumePending = resume;
      void resume.finally(() => {
        if (resumePending === resume) resumePending = null;
      });
    }
  }

  function voice(play) {
    const channel = master;
    if (!channel) return;
    const requestedAt = performance.now();
    function run() {
      // Never replay an old sound when a hidden or muted pet becomes audible.
      if (channel !== master || actx?.state !== "running") return;
      const time = performance.now();
      if (time - requestedAt > 700 || time - lastVoiceAt < 700) return;
      lastVoiceAt = time;
      play(actx);
    }
    if (actx.state === "running") run();
    else if (resumePending) void resumePending.then(run);
  }

  return {
    unlock,
    greet() {
      unlock();
      voice(dog ? (ac) => playBark(ac, master, coat) : playMeow);
    },
    chirp() {
      voice(playChirp);
    },
    breathe(wanted) {
      if (wantLoop === wanted) return;
      wantLoop = wanted;
      if (wanted) syncLoop();
      else stopLoop();
    },
    setActive(value) {
      active = value;
      if (!value) wantLoop = false;
      refreshOutput();
    },
    setEnabled(value) {
      enabled = value;
      refreshOutput();
      if (value) unlock();
    },
    setCoat(value) {
      if (coat === value) return;
      coat = value;
      if (dog) stopLoop();
    },
    dispose() {
      const context = actx;
      active = false;
      wantLoop = false;
      refreshOutput();
      actx = output = null;
      resumePending = null;
      if (context) void context.close().catch(() => {});
    },
  };
}
