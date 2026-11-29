const phrases = {
  launch:[96], entry:[440,660], spin:[220,330], signal:[247,370,494],
  reach:[392,494,587], super:[330,440,587,784],
  jackpot:[262,330,392,523,659,784,1047], round:[392,523,659],
  rush:[330,494,660,988], short:[330,440,330],
};
const scale = [110,130.81,164.81,146.83,110,130.81,196,164.81];

export function createAudio() {
  let context, master, timer, note = 0, running = false, st = false, muted = false;
  function tone(hz, at, duration, volume, type = 'sine') {
    const oscillator = context.createOscillator(), envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = hz;
    envelope.gain.setValueAtTime(.0001,at);
    envelope.gain.exponentialRampToValueAtTime(volume,at+.012);
    envelope.gain.exponentialRampToValueAtTime(.0001,at+duration);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(at);
    oscillator.stop(at+duration+.01);
  }
  function music() {
    clearInterval(timer);
    if (!running || muted || context?.state !== 'running') return;
    const beat = st ? 225 : 335;
    timer = setInterval(()=>{
      const hz = scale[note++ % scale.length] * (st ? 2 : 1), at = context.currentTime+.018;
      tone(hz,at,.25,.073,'triangle');
      if (note % 4 === 1) tone(hz/2,at,.35,.10);
      if (st && note % 2 === 0) tone(hz*1.5,at+.08,.15,.03);
    },beat);
  }
  function applyGain() {
    if (master) master.gain.setTargetAtTime(muted || !running ? .0001 : .2,context.currentTime,.045);
  }
  async function start() {
    running = true;
    if (!context) {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Audio) return;
      context = new Audio();
      master = context.createGain();
      master.gain.value = .0001;
      master.connect(context.destination);
    }
    try { await context.resume(); }
    catch { return; }
    applyGain();
    music();
  }
  function stop() {
    running = false;
    clearInterval(timer);
    applyGain();
  }
  function play(cue) {
    if (!running || muted || context?.state!=='running' || !phrases[cue]) return;
    const at=context.currentTime+.012, major=cue==='jackpot'||cue==='rush';
    phrases[cue].forEach((hz,i)=>{
      tone(hz,at+i*(major ? .108 : .065),major ? .46 : cue==='launch' ? .058 : .18,
        cue==='launch' ? .035 : major ? .16 : .095,major?'triangle':'sine');
      if (major && i%2===0) tone(hz/2,at+i*.108,.53,.07);
    });
  }
  return {
    start, stop, play,
    setMuted(value) { muted=value; applyGain(); music(); },
    setMode(value) { if(st===value)return;st=value;music(); },
  };
}
