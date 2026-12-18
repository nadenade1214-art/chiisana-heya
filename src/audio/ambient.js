// 環境音（雨・波・焚き火）。録音した素材（file）を、つなぎ目が分からないようにくり返して流す。
// 素材を読めなかったときは、雑音（ノイズ）を加工してその場で作る音（build）に切り替える。
// 環境音を足すときは SOUNDS に1つ足し、素材の出典を CREDITS.md に書く。
import { unlockAudio } from './context.js';
import { soundUrl, loadSample, forgetSample, measure } from './samples.js';

const OVERLAP = 4; // くり返しのつなぎ目で、前の音と次の音を重ねる秒数
const TARGET_LEVEL = 0.3; // 素材ごとの音量の差をならす目安（「大きめのところ」をこの大きさにそろえる）
const MAX_BOOST = 12; // 小さく録られた素材を、これより大きくはしない
const STEPS = 64;
const FADE_IN = Float32Array.from({ length: STEPS }, (_, i) => Math.sin((i / (STEPS - 1)) * Math.PI / 2));
const FADE_OUT = Float32Array.from({ length: STEPS }, (_, i) => Math.cos((i / (STEPS - 1)) * Math.PI / 2));

/**
 * 大きすぎる音をやわらかく抑える部品。小さく録られた素材を持ち上げると、
 * まれにある大きな音（焚き火の「ぱちっ」）が割れてしまうので、0.5 を超えたところから丸める。
 */
function softLimiter(context) {
  const N = 1025;
  const curve = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a <= 0.5 ? a : 0.5 + 0.4 * Math.tanh((a - 0.5) / 0.4));
  }
  const node = context.createWaveShaper();
  node.curve = curve;
  return node;
}

/**
 * 素材を、終わりと始まりを重ねながらくり返す。
 * 次の回は、いまの回が鳴り始めたときに予約する（裏のタブでタイマーが遅れても途切れないように）。
 */
function crossfadeLoop(context, buffer, out) {
  const overlap = Math.min(OVERLAP, buffer.duration / 4);
  const live = new Set();
  let stopped = false;
  let timer = 0;

  function schedule(when, first) {
    if (stopped) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const level = context.createGain();
    const end = when + buffer.duration;
    if (first) level.gain.setValueAtTime(1, when);
    else level.gain.setValueCurveAtTime(FADE_IN, when, overlap);
    level.gain.setValueCurveAtTime(FADE_OUT, end - overlap, overlap);
    source.connect(level).connect(out);
    source.start(when);
    live.add(source);
    source.onended = () => {
      live.delete(source);
      level.disconnect();
    };
    // この回が鳴り始めたころに、次の回を予約する。
    const wait = Math.max(0, when - context.currentTime) + 2;
    timer = setTimeout(() => schedule(end - overlap, false), wait * 1000);
  }
  schedule(context.currentTime + 0.05, true);

  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      for (const source of live) {
        try {
          source.stop();
        } catch { /* まだ始まっていない回は、止めなくてよい */ }
      }
    },
  };
}

/** ザーッという雑音。brown は低くこもった音、white は高くさらさらした音。 */
function noiseBuffer(context, seconds, kind) {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    if (kind === 'brown') {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else {
      data[i] = white;
    }
  }
  // くり返しのつなぎ目で「ぷつっ」と鳴らないように、始まりと終わりの高さをそろえる。
  const step = (data[length - 1] - data[0]) / (length - 1);
  for (let i = 0; i < length; i++) data[i] -= step * i;
  return buffer;
}

/** 小さな「ぱちっ」「ぽつっ」をちりばめた音。 */
function tickBuffer(context, seconds, perSecond, decaySeconds) {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  const decay = Math.floor(context.sampleRate * decaySeconds);
  const count = Math.floor(seconds * perSecond);
  for (let n = 0; n < count; n++) {
    const start = Math.floor(Math.random() * (length - decay));
    const strength = 0.3 + Math.random() * 0.7;
    for (let i = 0; i < decay; i++) {
      data[start + i] += (Math.random() * 2 - 1) * strength * Math.exp((-5 * i) / decay);
    }
  }
  return buffer;
}

function looped(context, buffer) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start();
  return source;
}

function filter(context, type, frequency, q = 0.7) {
  const node = context.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

function gain(context, value) {
  const node = context.createGain();
  node.gain.value = value;
  return node;
}

// file は録音した素材。build は予備の音で、部品を作って out につなぎ、止めるための部品のリストを返す。
export const SOUNDS = {
  rain: {
    label: '雨',
    file: 'rain/rain.mp3',
    build(context, out) {
      const hiss = looped(context, noiseBuffer(context, 4, 'white'));
      hiss.connect(filter(context, 'highpass', 1000)).connect(filter(context, 'lowpass', 7000)).connect(gain(context, 0.2)).connect(out);
      const rumble = looped(context, noiseBuffer(context, 5, 'brown'));
      rumble.connect(filter(context, 'lowpass', 420)).connect(gain(context, 0.5)).connect(out);
      const drops = looped(context, tickBuffer(context, 6, 26, 0.02));
      drops.connect(filter(context, 'bandpass', 3200, 0.9)).connect(gain(context, 0.16)).connect(out);
      return [hiss, rumble, drops];
    },
  },
  waves: {
    label: '波',
    file: 'waves/waves.mp3',
    build(context, out) {
      // ゆっくり寄せては返すように、音量を10秒ほどの周期でゆらす。
      const swell = gain(context, 0.5);
      const tide = context.createOscillator();
      tide.frequency.value = 0.1;
      tide.connect(gain(context, 0.42)).connect(swell.gain);
      tide.start();
      const body = looped(context, noiseBuffer(context, 5, 'brown'));
      body.connect(filter(context, 'lowpass', 750)).connect(gain(context, 1.1)).connect(swell);
      const foam = looped(context, noiseBuffer(context, 4, 'white'));
      foam.connect(filter(context, 'highpass', 1800)).connect(gain(context, 0.07)).connect(swell);
      swell.connect(out);
      return [tide, body, foam];
    },
  },
  fire: {
    label: '焚き火',
    file: 'fire/fire.mp3',
    build(context, out) {
      const roar = looped(context, noiseBuffer(context, 5, 'brown'));
      roar.connect(filter(context, 'lowpass', 320)).connect(gain(context, 0.75)).connect(out);
      const crackle = looped(context, tickBuffer(context, 7, 7, 0.035));
      crackle.connect(filter(context, 'bandpass', 2400, 0.8)).connect(gain(context, 0.5)).connect(out);
      return [roar, crackle];
    },
  },
};

const FADE = 0.8;

export function createAmbient() {
  let playing = null; // { id, sources, out }
  let volume = 0.5;
  let lastUrl = null; // 大きな素材をため込まないように、最後に使った1つだけ覚えておく

  function stop() {
    if (!playing) return;
    const { sources, out } = playing;
    const context = out.context;
    playing = null;
    out.gain.cancelScheduledValues(context.currentTime);
    out.gain.setValueAtTime(out.gain.value, context.currentTime);
    out.gain.linearRampToValueAtTime(0, context.currentTime + FADE);
    setTimeout(() => {
      for (const source of sources) source.stop();
      out.disconnect();
    }, FADE * 1000 + 100);
  }

  /** id の環境音を流す。null なら止める。音が使えない環境では false を返す。 */
  function play(id) {
    stop();
    if (!id || !SOUNDS[id]) return true;
    const context = unlockAudio();
    if (!context) return false;
    const def = SOUNDS[id];
    const out = context.createGain();
    out.gain.value = 0;
    out.connect(context.destination);
    const mine = { id, sources: [], out };
    playing = mine;

    const fadeIn = () => out.gain.linearRampToValueAtTime(volume, context.currentTime + FADE);
    const url = soundUrl(def.file);
    if (lastUrl && lastUrl !== url) forgetSample(lastUrl);
    lastUrl = url;
    loadSample(context, url)
      .then((buffer) => {
        if (playing !== mine) return; // 読んでいるあいだに、止めたか別の音に変えた
        const trim = context.createGain();
        const { typical } = measure(buffer);
        trim.gain.value = typical > 0 ? Math.min(MAX_BOOST, Math.max(0.25, TARGET_LEVEL / typical)) : 1;
        trim.connect(softLimiter(context)).connect(out);
        mine.sources.push(crossfadeLoop(context, buffer, trim));
        fadeIn();
      })
      .catch((error) => {
        console.warn('環境音の素材を読めなかったので、その場で作る音にします。', error);
        if (playing !== mine) return;
        mine.sources.push(...def.build(context, out));
        fadeIn();
      });
    return true;
  }

  function setVolume(value) {
    volume = value;
    if (!playing) return;
    const { out } = playing;
    out.gain.cancelScheduledValues(out.context.currentTime);
    out.gain.setTargetAtTime(volume, out.context.currentTime, 0.1);
  }

  return {
    play,
    stop,
    setVolume,
    get current() { return playing?.id ?? null; },
  };
}
