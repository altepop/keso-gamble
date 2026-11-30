// モードB共通AI。要求のviewと合法手だけを使用する決定的なヒューリスティック。
// 危険度は相対的な目安であり、放銃確率や実在プロの判断を再現した値ではない。
import { kindOf, toCounts, isHonor, isRed, isYaochu, doraFromIndicator } from '../tiles.js?v=web-f0b77717bf0bb772';
import { shanten, ukeire, waits } from '../shanten.js?v=web-f0b77717bf0bb772';
import { scoreHand } from '../score.js?v=web-f0b77717bf0bb772';
import { twoDrawShape } from '../hand-efficiency.js?v=web-f0b77717bf0bb772';
import { chooseAddedKan } from '../added-kan.js?v=web-f0b77717bf0bb772';
import { projectedHandValue, tenpaiAccess } from '../hand-value.js?v=web-f0b77717bf0bb772';

import { chooseTerminalEV } from '../terminal-ev.js?v=web-f0b77717bf0bb772';

export const COMMON_AI_VERSION = 'common-ai/1.0.8';
const ownMelds = (v) => v.melds[v.seat];
const closed = (v) => ownMelds(v).every((m) => m.type === 'ankan');
const meldKind = (m) => Math.min(...m.tiles.map(kindOf));
const rank = (scores, s) => 1 + scores.filter((p) => p > scores[s]).length;
const yakuhai = (v, k) => k >= 31 || k === 27 + Math.floor(v.round / 4) || k === 27 + (v.seat - v.dealer + 4) % 4;

/** 鳴かれた捨て牌を副露と二重に数えない（同じ実物IDは1枚）。 */
export function visibleCounts(v) {
  const ids = new Set([...v.hand, ...v.discards.flat().map((d) => d.id), ...v.melds.flat(2).flatMap((m) => m.tiles), ...v.doraIndicators]);
  return toCounts([...ids].map(kindOf));
}

function threats(v) {
  return v.riichi.flatMap((r, s) => {
    if (s === v.seat) return [];
    const open = v.melds[s].filter((m) => m.type !== 'ankan').length;
    const weight = r ? 1 : open >= 3 ? 0.55 : open === 2 && v.discards[s].length >= 9 ? 0.25 : 0;
    return weight ? [{ s, weight: weight * (s === v.dealer ? 1.25 : 1) }] : [];
  });
}

// 国士の単独待ちは、その牌を相手が1枚も持っていなくても成立する。
// 公開枚数で他の么九牌/雀頭が不可能な場合だけ除外する。
function kokushiPossible(v, k, s, visible) {
  if (!isYaochu(k) || v.melds[s].length) return false;
  const orphans = [0,8,9,17,18,26,27,28,29,30,31,32,33];
  return orphans.every(t => t === k || visible[t] < 4) && orphans.some(t => t !== k && visible[t] <= 2);
}

/** 未見牌と相手の河から成立し得る局所的な待ち形を数える。放銃確率ではない。
 * 単騎/双碰/順子の各形を等しい1経路として数え、全手牌の成立や頻度は推定しない。
 */
export function waitShapeSupport(v, k, s, visible = visibleCounts(v)) {
  const left = t => 4 - visible[t];
  const safe = new Set(v.discards[s].map(d => kindOf(d.id)));
  if (v.riichi[s]) for (const t of v.postRiichiSafe?.[s] ?? []) safe.add(t);
  const forms = [], add = (name, possible) => { total++; if (possible) forms.push(name); };
  let total = 0;
  add('tanki', left(k) >= 1);
  if (v.melds[s].length < 4) {
    add('shanpon', left(k) >= 2);
    if (!isHonor(k)) {
      const n = k % 9;
      if (n <= 6) add(n === 6 ? 'penchan' : 'ryanmenLow', left(k + 1) > 0 && left(k + 2) > 0 && (n === 6 || !safe.has(k + 3)));
      if (n >= 1 && n <= 7) add('kanchan', left(k - 1) > 0 && left(k + 1) > 0);
      if (n >= 2) add(n === 2 ? 'penchan' : 'ryanmenHigh', left(k - 2) > 0 && left(k - 1) > 0 && (n === 2 || !safe.has(k - 3)));
    }
  }
  // 通常形が消えても、国士が可能なら危険度を0にしない。
  if (!forms.length && kokushiPossible(v, k, s, visible)) { total++; forms.push('kokushi'); }
  return { forms, total, possible: forms.length };
}

/** 複数の相手それぞれに対して評価。現物の和集合を安全牌にしない。 */
export function tileDanger(v, k, visible = visibleCounts(v)) {
  let risk = 0;
  for (const { s, weight } of threats(v)) {
    const river = new Set(v.discards[s].map((d) => kindOf(d.id)));
    if (river.has(k) || v.riichi[s] && v.postRiichiSafe?.[s]?.includes(k)) continue;
    let d = 1;
    if (isHonor(k)) d = visible[k] === 4 && kokushiPossible(v, k, s, visible) ? 0.08 : [1, 0.75, 0.35, 0.08, 0][Math.min(4, visible[k])];
    else {
      const n = k % 9;
      d = n === 0 || n === 8 ? 0.65 : n === 1 || n === 7 ? 0.85 : 1;
      // 局所的な全待ち形が成立しないときだけ、ロン不可能として除外する。
      // 残る形の数をそのまま確率/危険度へ変換する配点は、検証で採用を見送った。
      if (waitShapeSupport(v, k, s, visible).possible === 0) continue;
      const low = n <= 5 && river.has(k + 3), high = n >= 3 && river.has(k - 3);
      if ((n <= 2 && low) || (n >= 6 && high) || (low && high)) d *= 0.5;
      if ((n > 0 && visible[k - 1] === 4) || (n < 8 && visible[k + 1] === 4)) d *= 0.65;
    }
    if (v.doraIndicators.some((id) => doraFromIndicator(kindOf(id)) === k)) d *= 1.3;
    risk += d * weight;
  }
  return risk;
}

// 鳴いた後の役の道筋。ドラだけの手を役ありと扱わない。
function openYaku(v, counts) {
  const ms = ownMelds(v);
  if (ms.some((m) => m.type !== 'chi' && yakuhai(v, meldKind(m))) || counts.some((n, k) => n >= 3 && yakuhai(v, k))) return true;
  const kinds = [...counts.flatMap((n, k) => n ? [k] : []), ...ms.flatMap((m) => m.tiles.map(kindOf))];
  if (kinds.every((k) => !isYaochu(k))) return true;
  if (new Set(kinds.filter((k) => k < 27).map((k) => Math.floor(k / 9))).size === 1) return true;
  return ms.every((m) => m.type !== 'chi') && counts.filter((n) => n >= 2).length + ms.length >= 4;
}

function scoreAt(v, counts, winTile, tsumo, riichi = false) {
  return scoreHand({ counts, melds: ownMelds(v).map((m) => ({ type: m.type, kind: meldKind(m) })), winTile, tsumo,
    seatWind: (v.seat - v.dealer + 4) % 4, roundWind: Math.floor(v.round / 4), honba: v.honba,
    doraIndicators: v.doraIndicators.map(kindOf), reds: [...v.hand, ...ownMelds(v).flatMap((m) => m.tiles)].filter(isRed).length,
    flags: { riichi } });
}

function valueOf(v, c, u, riichi = false, policy = {}) {
  if (u.shanten === 0) {
    let total = 0, weight = 0, ron = 0;
    for (const t of u.tiles) {
      if (!t.left) continue;
      const a = c.slice(); a[t.kind]++;
      const r = scoreAt(v, a, t.kind, false, riichi), ts = scoreAt(v, a, t.kind, true, riichi);
      const val = r?.total ?? ts?.total ?? 0;
      total += val * t.left; weight += t.left;
      if (r) ron += t.left;
    }
    return { points: weight ? total / weight : 0, ron };
  }
  if (policy.value) return { ...projectedHandValue(v, c, openYaku(v, c)), ron: 0 };
  const all = [...v.hand, ...ownMelds(v).flatMap((m) => m.tiles)];
  let han = closed(v) ? 1 : openYaku(v, c) ? 1 : 0;
  if (!han) return { points: 0, ron: 0 };
  han += all.filter(isRed).length;
  for (const id of v.doraIndicators) han += all.filter((t) => kindOf(t) === doraFromIndicator(kindOf(id))).length;
  return { points: Math.min(12000, 1000 * 2 ** Math.min(han - 1, 4)), ron: 0 };
}

/** 和了後の点差（公開されている点数と確定した和了点だけ）。 */
export function scoresAfterWin(v, score, loser = null) {
  const s = v.scores.slice();
  if (loser != null) { s[loser] -= score.total; s[v.seat] += score.total; }
  else for (let p = 0; p < 4; p++) {
    if (p === v.seat) continue;
    const pay = v.seat === v.dealer ? score.points.fromEach : p === v.dealer ? score.points.fromDealer : score.points.fromOthers;
    s[p] -= pay; s[v.seat] += pay;
  }
  s[v.seat] += v.kyotaku * 1000;
  return s;
}

function shouldWin(req, score, tsumo) {
  const v = req.view;
  // ラスで、ロンでは着順が変わらずツモなら変わる場合だけ、早い巡目にツモを目指す。
  // 見逃しは同巡内フリテンになる。リーチ後と残り少ない局では見逃さない。
  if (tsumo || v.round !== (v.lastRound??7) || v.seat === v.dealer || rank(v.scores, v.seat) !== 4 || v.riichi[v.seat] || v.wallLeft < 12) return true;
  if (rank(scoresAfterWin(v, score, req.from), v.seat) < 4) return true;
  const c = toCounts([...v.hand, req.tile].map(kindOf));
  const t = scoreAt({ ...v, hand: [...v.hand, req.tile] }, c, kindOf(req.tile), true);
  return !t || rank(scoresAfterWin(v, t), v.seat) === 4;
}

function candidates(v, ids, policy = {}, lastDiscard = false) {
  const visible = visibleCounts(v), tried = new Set(), out = [];
  for (const id of [...ids].sort((a, b) => Number(isRed(a)) - Number(isRed(b)) || a - b)) {
    const k = kindOf(id); if (tried.has(k)) continue; tried.add(k);
    const hand = v.hand.filter((t) => t !== id), next = { ...v, hand };
    const c = toCounts(hand.map(kindOf));
    const u = ukeire(c, ownMelds(v).length, visible);
    const val = valueOf(next, c, u, false, policy);
    const danger = tileDanger(v, k, visible);
    const access = policy.pressure && u.shanten === 0 ? tenpaiAccess(v, u, k) : null;
    // 強い聴牌は押す余地を残し、遠い手・安い手は安全を優先する。
    let riskWeight = u.shanten === 0 ? Math.max(7, 44 - val.points / 180) : u.shanten === 1 ? Math.max(40, 190 - val.points / 70) : 650;
    // 一向聴の押し引きの比較用（本番は1＝変更なし）。0.8は検証で採用根拠が出ず見送った（docs/MODE_B_ONE_SHANTEN.md）。
    if (u.shanten === 1 && (policy.oneShantenPush ?? 1) !== 1) riskWeight *= policy.oneShantenPush;
    // 待ちが少ない/フリテンの聴牌を、広いロン可能な聴牌と同じ押しにしない。
    if (access) riskWeight *= Math.max(1, 8 / Math.max(2, access.effectiveOuts));
    if (v.round === (v.lastRound??7)) {
      const place = rank(v.scores, v.seat);
      if (place === 1) riskWeight *= 1.7;
      if (place === 4) riskWeight *= 0.65;
    }
    const dora = v.doraIndicators.filter((d) => doraFromIndicator(kindOf(d)) === k).length + Number(isRed(id));
    const score = -u.shanten * 110 + (access?.effectiveOuts ?? u.total) * 1.4 + Math.min(16, val.points / 600) - danger * riskWeight - dora * 5 + (isHonor(k) ? 0.15 : 0);
    out.push({ id, c, u, val, danger, score, view: next, access });
  }
  out.sort((a, b) => b.score - a.score || a.id - b.id);
  // 最後のツモ後は受け入れ/打点のために同じ流局扱いの危険牌を選ばない。
  // 聴牌を取る/崩すという従来の選択は保持し、その範囲で危険度が下がる場合だけ変更。
  // 同危険度なら従来順。鳴きの検討中（まだ打牌を選んでいない段階）には適用しない。
  if (lastDiscard && v.wallLeft === 0 && out.length) {
    const formalReady = c => c.u.shanten === 0 && c.u.tiles.length > 0;
    const ready = formalReady(out[0]);
    const safest = out.reduce((best, c) => formalReady(c) === ready && c.danger < best.danger ? c : best, out[0]);
    const selected = policy.terminalEV ? chooseTerminalEV(v, out, safest) : safest;
    if (selected !== out[0]) return [selected, ...out.filter(c => c !== selected)];
  }
  const first = out[0];
  // 攻撃中の相手/副露/終局条件には触れず、従来なら実物IDで決めた同評価だけを比較。
  if (first?.u.shanten === 1 && ownMelds(v).length === 0 && !threats(v).length && v.round < (v.lastRound??7) && v.wallLeft >= 8) {
    const tied = out.filter(c => c.u.shanten === 1 && Math.abs(c.score - first.score) < 1e-9 && c.u.total === first.u.total && c.val.points === first.val.points && c.danger === first.danger);
    if (tied.length > 1) {
      for (const c of tied) c.twoDraw = twoDrawShape(c.c, visible);
      tied.sort((a, b) => b.twoDraw.ways - a.twoDraw.ways || a.id - b.id);
      if (tied[0] !== first) return [tied[0], ...out.filter(c => c !== tied[0])];
    }
  }
  return out;
}

/** 残っている全待ちで、誰からロンしても単独トップで終局できるか。
 * 公開の点棒・本場/供託と自分の役だけを使う。親の和了は連荘するため対象外。
 * NAGAのモデル/解析出力から推定した確率ではない。
 */
export function canFinishFirstWithoutRiichi(v, counts, acceptance) {
  if (v.round !== (v.lastRound??7) || v.seat === v.dealer || v.furiten || acceptance.shanten !== 0) return false;
  const live = acceptance.tiles.filter(t => t.left > 0);
  if (!live.length) return false;
  // フリテンは待ち全体で判定（残り0枚の待ちを自分が切っていた場合も含む）。
  const waiting = new Set(waits(counts, ownMelds(v).length));
  if (v.discards[v.seat].some(d => waiting.has(kindOf(d.id)))) return false;
  return live.every(t => {
    const hand = counts.slice(); hand[t.kind]++;
    const score = scoreAt(v, hand, t.kind, false);
    if (!score) return false;
    return v.scores.every((_, loser) => {
      if (loser === v.seat) return true;
      const after = scoresAfterWin(v, score, loser);
      return after.every((p, s) => s === v.seat || after[v.seat] > p);
    });
  });
}

function chooseCall(req, policy) {
  const v = req.view, o = req.options, current = shanten(toCounts(v.hand.map(kindOf)), ownMelds(v).length);
  const calls = [...(o.pon ? [{ type: 'pon', use: o.pon }] : []), ...(o.chi ?? []).map((use) => ({ type: 'chi', use }))];
  const currentCounts = toCounts(v.hand.map(kindOf));
  const before = policy.value && closed(v) && current === 1 ? ukeire(currentCounts, ownMelds(v).length, visibleCounts(v)) : null;
  const closedValue = before ? valueOf(v, currentCounts, before, false, policy).points : 0;
  let best = null;
  for (const call of calls) {
    const kinds = [...call.use, req.tile].map(kindOf).sort((a, b) => a - b), k = kindOf(req.tile);
    const meld = { type: call.type, tiles: [...call.use, req.tile], from: req.from };
    const hand = v.hand.filter((id) => !call.use.includes(id));
    const melds = v.melds.map((ms, s) => s === v.seat ? [...ms, meld] : ms);
    const next = { ...v, hand, melds };
    const forbidden = new Set([k]);
    if (call.type === 'chi') {
      if (k === kinds[0] && kinds[0] % 9 <= 5) forbidden.add(kinds[0] + 3);
      if (k === kinds[0] + 2 && kinds[0] % 9 >= 1) forbidden.add(kinds[0] - 1);
    }
    const choices = candidates(next, hand.filter((id) => !forbidden.has(kindOf(id))), policy);
    for (const c of choices) {
      if (!openYaku(c.view, c.c) || !c.val.points || c.u.shanten >= current) continue;
      if (threats(v).length && (c.u.shanten > 0 || c.danger > 0.8 && c.val.points < 5200)) continue;
      if (c.u.shanten > 1 || c.u.total < 3) continue;
      // 門前の良形一向聴は、安い愚形聴牌のために崩しにくくする。
      if (closed(v) && !yakuhai(v, k) && c.val.points < 2000 && c.u.total < 5) continue;
      // 受け入れの広い門前一向聴を、打点が下がる狭い聴牌だけのために崩さない。
      if (before?.total >= 8 && c.u.shanten === 0 && c.u.total < 5 && c.val.points < closedValue && !yakuhai(v, k)) continue;
      if (!best || c.score > best.score) best = { ...c, call };
      break;
    }
  }
  return best ? { type: best.call.type, ...(best.call.type === 'chi' ? { use: best.call.use } : {}) } : { type: 'pass' };
}

function decide(req, policy) {
  const v = req.view, o = req.options;
  if (req.type === 'draw') {
    // 自分-3000/相手+1000、または自分-1000/相手+3000で、最大4000点差が縮む。
    const lead = v.scores[v.seat] - Math.max(...v.scores.filter((_, s) => s !== v.seat));
    return { type: v.round === (v.lastRound??7) && v.seat === v.dealer && !v.riichi[v.seat] && lead > 4000 ? 'noten' : 'tenpai' };
  }
  if (req.type === 'call') {
    if (o.ron && shouldWin(req, o.ron, false)) return { type: 'ron' };
    if (o.ron) return { type: 'pass' };
    return chooseCall(req, policy);
  }
  if (o.tsumo) return { type: 'tsumo' };
  if (v.riichi[v.seat]) {
    if (o.ankan.length) return { type: 'ankan', kind: o.ankan[0] };
    return { type: 'discard', id: o.discard[0] };
  }
  const best = candidates(v, o.discard, policy, true)[0];
  if (o.kakan.length) {
    const kan = chooseAddedKan(req, { type: 'discard', id: best.id }, visibleCounts(v));
    if (kan) return kan;
  }
  let riichi = false;
  if (o.riichi.includes(best.id) && best.u.total > 0) {
    const c = best.c;
    const furiten = best.access?.furiten ?? v.discards[v.seat].some((d) => waits(c, ownMelds(v).length).includes(kindOf(d.id)));
    riichi = !furiten && (best.u.total >= 3 || !best.val.ron) && (best.danger < 0.8 || best.val.points >= 5200 || !threats(v).length);
    // 既に押す打牌を選んだ広い役なし聴牌は、一軒リーチへ追いついたとき立直でロンを可能にする。
    if (policy.pressure && !furiten && !best.val.ron && best.u.total >= 6 && best.danger <= 1 && v.wallLeft >= 12 && v.riichi.filter((r,s) => r && s !== v.seat).length === 1) riichi = true;
    // 最終局の先行時、役あり・打点十分の手はダマで和了を拾えるようにする。
    if (v.round === (v.lastRound??7) && rank(v.scores, v.seat) === 1 && best.val.ron && best.val.points >= 3900) riichi = false;
    if (v.round === (v.lastRound??7) && rank(v.scores, v.seat) === 4 && best.u.total >= 2 && best.danger < 1.5) riichi = !furiten;
    // 安い手でも終局の目的を達成できるなら、リーチでロンの機会を狭めない。
    if (canFinishFirstWithoutRiichi(best.view, best.c, best.u)) riichi = false;
  }
  return { type: 'discard', id: best.id, ...(riichi ? { riichi: true } : {}) };
}

// 比較時に片方ずつ無効化できる。設定はクロージャ内に固定し、要求や共有状態を書き換えない。
export function createCommonAgent({ pressure = true, value = true, oneShantenPush = 1, terminalEV = true } = {}) {
  if (!(oneShantenPush > 0)) throw new Error('oneShantenPush は正の数');
  const policy = Object.freeze({ pressure: Boolean(pressure), value: Boolean(value), terminalEV: Boolean(terminalEV), oneShantenPush });
  return req => decide(req, policy);
}
export const commonAgent = createCommonAgent();
