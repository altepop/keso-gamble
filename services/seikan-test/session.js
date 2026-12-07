const packs = Object.freeze({'100':100,'500':500,'1000':1000,'5000':5000});
const price = 50;
const holdColors = [[1,.25,.12],[2,.33,.55],[3,.15,.90],[4,.05,1]];
const keyPattern = /^[a-zA-Z0-9_-]{8,100}$/;
const dayOf = now => new Date(now + 9 * 3600000).toISOString().slice(0,10);
const validCount = n => Number.isSafeInteger(n) && n >= 0;

export class SessionError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function requireState(ok, message, status = 409) {
  if (!ok) throw new SessionError(status,message);
}

export function initialState(now, testKp = 500000) {
  return {testKp, balls:0, playing:false, seq:0, pending:{}, mode:'normal', left:0,
    credits:0, firingAt:now, firingBudget:5, requestBudget:12, day:dayOf(now), buys:0, sells:0};
}

function advanceClock(s, now) {
  const today = dayOf(now);
  if (s.day !== today) {
    s.day = today;
    s.buys = 0;
    s.sells = 0;
  }
  const elapsed = Math.max(0,now-s.firingAt);
  s.firingBudget = Math.min(40,s.firingBudget + elapsed/600);
  s.requestBudget = Math.min(12,s.requestBudget + elapsed/250);
  requireState(s.requestBudget>=1,'operation_rate',429);
  s.requestBudget--;
  s.firingAt = now;
}

function consumeShots(s, fired) {
  requireState(validCount(fired) && fired <= 40,'invalid_fired',400);
  requireState(s.firingBudget + 1e-9 >= fired,'firing_rate',429);
  requireState(s.balls >= fired,'insufficient_balls');
  s.balls -= fired;
  s.firingBudget -= fired;
  s.credits += fired;
}

function probEffects(prob, hit, random) {
  let roll = random(), lv = 0;
  for (const [level,share,reliability] of holdColors) {
    const chance = hit ? share : share * prob * (1-reliability) / (reliability*(1-prob));
    if (roll < chance) { lv = level; break; }
    roll -= chance;
  }
  // The server contract has no per-player presentation toggles. Leave optional
  // warning effects to a later negotiated capability; hold colours match the demo.
  return {lv,bare:0,hintRed:random()<.4};
}

function spin(s, random) {
  requireState(s.credits >= 5,'five_shots_required');
  s.credits -= 5;
  const mode = s.mode;
  const residual = mode === 'zan';
  const fast = mode === 'st' || residual || mode === 'jitan';
  const prob = mode === 'st' || residual ? 1/45 : 1/99;
  const modeLeft = mode === 'normal' ? 0 : s.left - 1;
  const hit = random() < prob;
  const zenkai = hit && !fast && random() < .015;
  const stEntry = hit ? zenkai || random() < .5 : null;
  const seq = ++s.seq;
  s.balls += 3;
  const result = {hit,...probEffects(prob,hit,random),zenkai,stEntry,balls:s.balls,seq,mode,modeLeft};
  if (hit) {
    s.mode = stEntry ? 'st' : 'jitan';
    s.left = stEntry ? 60 : 8;
    s.pending[seq] = {mode:s.mode,modeLeft:s.left};
    s.stBoundary = null;
  } else {
    s.left = modeLeft;
    if (mode === 'st' && modeLeft === 0) {
      // The number of residual holds is only known when the last ST spin
      // finishes. The browser must acknowledge that boundary before more draws.
      s.stBoundary = seq;
    } else if (fast && modeLeft === 0) s.mode = 'normal';
  }
  return result;
}

export function operationInput(action, supplied) {
  requireState(supplied && typeof supplied === 'object' && !Array.isArray(supplied) &&
    keyPattern.test(supplied.idem??''),'invalid_idem',400);
  switch(action) {
    case 'open': return {};
    case 'exchange': return {direction:supplied.direction,pack:supplied.pack};
    case 'draw':
    case 'sync':
    case 'settle': return {fired:supplied.fired};
    case 'payout': return {type:supplied.type,seq:supplied.seq,fired:supplied.fired};
    case 'finish-st': return {seq:supplied.seq,residual:supplied.residual};
    default: throw new SessionError(404,'not_found');
  }
}

export function applyOperation(prior, action, input, now, random) {
  const s = structuredClone(prior);
  advanceClock(s,now);
  let result;
  if (action === 'exchange') {
    requireState(!s.playing,'settle_first');
    const {direction,pack} = input;
    requireState(typeof pack === 'string' && Object.hasOwn(packs,pack),'unknown_pack',400);
    requireState(direction==='buy'||direction==='sell','unknown_direction',400);
    const count = packs[pack], buying = direction === 'buy';
    const quantity = buying ? 'buys' : 'sells';
    requireState(s[quantity]<20,'daily_limit',429);
    requireState(buying ? s.testKp >= price*count : s.balls >= count,'insufficient_balance');
    s[quantity]++;
    s.balls += buying ? count : -count;
    s.testKp += buying ? -price*count : price*count;
    result = {balls:s.balls,testKp:s.testKp};
  } else if (action === 'open') {
    requireState(!s.playing && s.balls>0,'cannot_open');
    Object.assign(s,{playing:true,mode:'normal',left:0,credits:0,pending:{},stBoundary:null,
      firingBudget:5,firingAt:now});
    result = {balls:s.balls};
  } else {
    requireState(s.playing,'session_closed');
    if (action !== 'finish-st') consumeShots(s,input.fired);
    if (action === 'draw') {
      requireState(s.stBoundary==null,'st_boundary_pending');
      requireState(Object.keys(s.pending).length<4,'payout_queue_full');
      result = spin(s,random);
    } else if (action === 'payout') {
      requireState(input.type==='jackpot' && validCount(input.seq),'invalid_payout',400);
      const [oldest] = Object.keys(s.pending);
      requireState(oldest===String(input.seq),'payout_unavailable');
      const payout = s.pending[oldest];
      delete s.pending[oldest];
      s.balls += 360;
      result = {balls:s.balls,...payout};
    } else if (action === 'finish-st') {
      requireState(validCount(input.residual) && input.residual<=4,'invalid_residual',400);
      requireState(validCount(input.seq) && s.stBoundary===input.seq,'st_boundary_mismatch');
      s.mode = input.residual ? 'zan' : 'normal';
      s.left = input.residual;
      s.stBoundary = null;
      result = {mode:s.mode,modeLeft:s.left};
    } else if (action === 'settle') {
      requireState(Object.keys(s.pending).length===0,'payout_pending');
      s.playing = false;
      result = {balls:s.balls};
    } else result = {balls:s.balls};
  }
  return {state:s,result};
}
