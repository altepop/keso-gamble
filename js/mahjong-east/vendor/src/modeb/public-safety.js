// リーチ成立後に、ロンされず通過した捨て牌だけを公開牌の履歴から得る。
// 配牌/ツモ牌の種類/相手のフリテン状態は読まない。
export function postRiichiSafeDiscards(events) {
  const accepted = new Set(), safe = Array.from({ length: 4 }, () => new Set());
  // call要求では最後の捨て牌へのロン判定が途中。その牌を現物に早変わりさせない。
  const end = events.at(-1)?.t === 'discard' ? events.length - 1 : events.length;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.t === 'riichi') accepted.add(e.s);
    if (e.t !== 'discard' || i >= end) continue;
    for (const seat of accepted) safe[seat].add(e.id >> 2);
  }
  return safe.map(set => [...set].sort((a,b) => a-b));
}
