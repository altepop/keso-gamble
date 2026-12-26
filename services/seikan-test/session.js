const packs = Object.freeze({'100':100,'500':500,'1000':1000,'5000':5000});
const price = 50;
const modes = new Set(['normal','st','jitan','zan']);
const holdColors = [[1,.25,.12],[2,.33,.55],[3,.15,.90],[4,.05,.95]];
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
  return {testKp, balls:0, playing:false, seq:0, pending:{}, holds:[], active:null, reserved:0, mode:'normal', left:0,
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
  s.firingBudget = Math.min(40,s.firingBudget + elapsed/300);
  s.requestBudget = Math.min(12,s.requestBudget + elapsed/250);
  requireState(s.requestBudget>=1,'operation_rate',429);
  s.requestBudget--;
  s.firingAt = now;
}

// Follows the spin on screen, never a queued result: switching on the draw would
// reveal a win before its reels stop.
const isSupport = mode => mode === 'st' || mode === 'jitan';

function consumeShots(s, fired, over = 0) {
  requireState(validCount(over) && over <= 8,'invalid_over',400);
  requireState(validCount(fired) && fired <= 40,'invalid_fired',400);
  requireState(s.firingBudget + 1e-9 >= fired,'firing_rate',429);
  if (s.support) {
    // Right-hand play in ST / short time: shots cost nothing and earn draws faster.
    // The stock of draws is capped, so idling here cannot bank free draws.
    s.firingBudget -= fired;
    s.credits = Math.max(s.credits,Math.min(20,s.credits + fired*3));
    return;
  }
  requireState(s.balls >= fired && s.reserved >= fired,'insufficient_reserved_balls');
  s.balls -= fired;
  s.reserved -= fired;
  s.firingBudget -= fired;
  s.credits += fired;
  // Balls entering while all four holds are full still win their prize balls,
  // paid for by the same five shots a draw costs.
  requireState(s.credits >= over*5,'insufficient_shots');
  s.credits -= over*5;
  s.balls += over*3;
}

export function probEffects(prob, hit, random) {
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
  if (!s.support) s.balls += 3;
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
      s.mode = 'zan';
      s.left = 4;
    } else if (fast && modeLeft === 0) s.mode = 'normal';
  }
  return result;
}

// Recovery uses only server-confirmed test balances. Unreported browser shots
// cannot be reconstructed. No client-supplied amount can create a payout.
function recoveryQuote(s){
  return {generation:s.generation??0,balls:s.balls,reserved:s.reserved,pendingPayout:Object.keys(s.pending).length*360};
}
// The table a returning player finds: queued losing spins are already counted, and
// the short chance after the last ST spin ends with its queue.
function tableState(s){
  return s.left>0 && (s.mode==='st'||s.mode==='jitan') ? {mode:s.mode,modeLeft:s.left} : {mode:'normal',modeLeft:0};
}
const shotsOf = ({fired,over}) => over===undefined ? {fired} : {fired,over};
export function operationInput(action, supplied) {
  requireState(supplied && typeof supplied === 'object' && !Array.isArray(supplied) &&
    keyPattern.test(supplied.idem??''),'invalid_idem',400);
  switch(action) {
    case 'status': return {};
    case 'recover': return {generation:supplied.generation,balls:supplied.balls,reserved:supplied.reserved,pendingPayout:supplied.pendingPayout};
    case 'resume': return {generation:supplied.generation,balls:supplied.balls,reserved:supplied.reserved,pendingPayout:supplied.pendingPayout,run:supplied.run};
    case 'open': return {run:supplied.run};
    case 'spin-start': return {seq:supplied.seq,...shotsOf(supplied)};
    case 'reserve': return {amount:supplied.amount};
    case 'exchange': return {direction:supplied.direction,pack:supplied.pack};
    case 'draw':
    case 'sync':
    case 'settle': return {...shotsOf(supplied)};
    case 'payout': return {type:supplied.type,seq:supplied.seq,...shotsOf(supplied)};
    default: throw new SessionError(404,'not_found');
  }
}

export function applyOperation(prior, action, input, now, random) {
  const s = structuredClone(prior);
  advanceClock(s,now);
  let result;
  if (action === 'status') {
    result = {balls:s.balls,testKp:s.testKp,playing:s.playing,...(s.playing?{recovery:recoveryQuote(s),table:tableState(s)}:{})};
  } else if (action === 'exchange') {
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
  } else if(action==='recover'||action==='resume'){
    requireState(s.playing,'session_closed');
    const quote=recoveryQuote(s);
    requireState(Object.keys(quote).every(k=>validCount(input[k])&&input[k]===quote[k]),'recovery_changed');
    requireState(validCount(quote.pendingPayout)&&validCount(s.balls+quote.pendingPayout),'invalid_recovery');
    // Pay only committed, unpaid server outcomes; never redraw or reset KP.
    // Releasing the unused/unreported reservation is a test-only policy.
    s.balls+=quote.pendingPayout;
    if(action==='resume'){
      // Like a real machine, the table keeps its mode while nobody is sitting at it.
      const table=tableState(s);
      Object.assign(s,{generation:(s.generation??0)+1,run:input.run,holds:[],active:null,pending:{},reserved:0,credits:0,stBoundary:null,
        mode:table.mode,left:table.modeLeft,support:isSupport(table.mode),firingBudget:Math.min(5,s.firingBudget??0),firingAt:now});
      result={balls:s.balls,...table,recoveredPayout:quote.pendingPayout};
      return {state:s,result};
    }
    Object.assign(s,{playing:false,run:null,holds:[],active:null,pending:{},reserved:0,credits:0,stBoundary:null,mode:'normal',left:0,support:false});
    result={balls:s.balls,testKp:s.testKp,recoveredPayout:quote.pendingPayout};
  } else if (action === 'open') {
    requireState(!s.playing && s.balls>0,'cannot_open');
    Object.assign(s,{generation:(s.generation??0)+1,playing:true,mode:'normal',left:0,support:false,credits:0,pending:{},stBoundary:null,
      firingBudget:5,firingAt:now,run:input.run,holds:[],active:null,reserved:0});
    result = {balls:s.balls};
  } else {
    requireState(s.playing,'session_closed');
    if (action === 'reserve') {
      requireState(input.amount===100,'invalid_reservation',400);
      s.reserved = Math.min(s.balls,Math.max(s.reserved,input.amount));
      result = {balls:s.balls,allowance:s.reserved};
    } else if (action === 'spin-start') {
      requireState(validCount(input.seq) && s.holds[0]?.seq===input.seq,'hold_sequence');
      requireState(!s.active || !s.pending[s.active.seq],'payout_pending');
      consumeShots(s,input.fired??0,input.over);
      const next = s.holds.shift();
      s.support = isSupport(next.mode);
      s.active = next;
      if (s.stBoundary===next.seq) {
        const residual = s.holds.filter(hold=>hold.mode==='zan');
        for (const [i,hold] of residual.entries()) hold.modeLeft = residual.length-i-1;
        if (s.mode==='zan') { s.mode='normal'; s.left=0; }
        s.stBoundary = null;
      }
      result = {mode:next.mode,modeLeft:next.modeLeft,balls:s.balls};
    } else if (action === 'draw') {
      consumeShots(s,input.fired,input.over);
      requireState(s.holds.length<4,'hold_queue_full');
      result = spin(s,random);
      requireState(modes.has(result.mode),'invalid_mode');
      s.holds.push({seq:result.seq,mode:result.mode,modeLeft:result.modeLeft});
    } else if (action === 'payout') {
      consumeShots(s,input.fired,input.over);
      requireState(input.type==='jackpot' && validCount(input.seq),'invalid_payout',400);
      const [oldest] = Object.keys(s.pending);
      requireState(s.active?.seq===input.seq && oldest===String(input.seq),'payout_unavailable');
      const payout = s.pending[oldest];
      delete s.pending[oldest];
      s.balls += 360;
      s.support = isSupport(payout.mode);
      result = {balls:s.balls,...payout};
    } else if (action === 'settle') {
      consumeShots(s,input.fired,input.over);
      requireState(Object.keys(s.pending).length===0,'payout_pending');
      s.playing = false;
      s.holds = [];
      s.reserved = 0;
      result = {balls:s.balls};
    } else {
      consumeShots(s,input.fired,input.over);
      result = {balls:s.balls,allowance:s.reserved};
    }
  }
  return {state:s,result};
}
