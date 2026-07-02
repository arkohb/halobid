// Web Audio beeps for the auction counter
let ctx;
function ensureCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
function tone(freq, dur = 0.09, gain = 0.12, type = "sine", when = 0) {
  try {
    const c = ensureCtx();
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, c.currentTime + when);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + when + dur);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime + when); o.stop(c.currentTime + when + dur + 0.02);
  } catch { /* audio blocked until user interacts */ }
}
export const sounds = {
  heartbeat: () => tone(520, 0.05, 0.05, "sine"),         // soft pulse every second while a bid stands
  outbid: () => { tone(700, 0.09, 0.16, "square"); tone(880, 0.09, 0.16, "square", 0.11); tone(1050, 0.12, 0.16, "square", 0.22); }, // you lost the lead
  tick: () => tone(880, 0.07, 0.10, "square"),            // each second in the final 5
  urgentTick: () => tone(1180, 0.08, 0.14, "square"),     // final 2 seconds
  bid: () => { tone(620, 0.08, 0.12, "triangle"); tone(930, 0.10, 0.12, "triangle", 0.07); },
  sold: () => { tone(520, 0.16, 0.16, "sine"); tone(390, 0.22, 0.16, "sine", 0.14); tone(260, 0.35, 0.18, "sine", 0.3); },
  unlock: ensureCtx, // call on first user gesture
};
