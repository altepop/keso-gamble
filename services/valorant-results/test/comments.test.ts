import test from 'node:test';
import assert from 'node:assert/strict';
import legacy from '../taunts.json' with { type: 'json' };
import catalogue from '../meme-quotes.json' with { type: 'json' };
import { commentTones, commentToneNames, commentPools, memeQuotes, resultComment, selectedTone, winningCommentGroups, losingCommentGroups } from '../src/comments.ts';
import type { CommentGroup, Tone } from '../src/comments.ts';

const groups = Object.keys(commentTones) as CommentGroup[];

test('all situations keep the original catalogue and separate authored lines from sourced memes', () => {
  // Count distinct wording, not repeated mappings of one quotation to several situations.
  assert.ok(new Set(Object.values(commentPools).flat()).size >= 8113);
  assert.deepEqual([...commentToneNames].sort(), ['dry', 'hot', 'meme', 'net', 'normal', 'roast']);
  for (const group of groups) {
    assert.deepEqual(Object.keys(commentTones[group]).sort(), [...commentToneNames].sort());
    for (const tone of ['dry', 'hot', 'normal', 'roast'] as Tone[]) assert.ok(commentTones[group][tone].length >= 5);
    assert.ok(commentTones[group].net.length >= 9);
    assert.ok(commentTones[group].meme.length > 0);
    for (const line of (legacy as Record<string, string[]>)[group] ?? []) assert.ok(commentPools[group].includes(line));
  }
});

test('every tone and line can be selected within its eligible situation', () => {
  for (const group of groups) {
    // Precompute membership and stop only when every required line has been
    // observed. The 1% hot/normal pools need more draws than the old cap.
    const expected = new Map<Tone, Set<string>>();
    const allowed = new Map<Tone, Set<string>>();
    let remaining = 0;
    for (const tone of commentToneNames) {
      const target = new Set(commentTones[group][tone].map(line => line.replaceAll('{streak}', '7')));
      expected.set(tone, target);
      remaining += target.size;
      const permitted = new Set(target);
      if (tone === 'normal') for (const line of (legacy as Record<string, string[]>)[group] ?? []) permitted.add(line.replaceAll('{streak}', '7'));
      allowed.set(tone, permitted);
    }
    for (let n = 0; n < 250000 && remaining > 0; n++) {
      const id = 'tone-coverage-' + n, tone = selectedTone(id, 'test-player', group);
      const text = resultComment(id, 'test-player', group, 7).split('\n💬 ')[1];
      assert.ok(allowed.get(tone)?.has(text), group + ':' + tone);
      if (expected.get(tone)!.delete(text)) remaining--;
    }
    for (const [tone, missing] of expected) assert.equal(missing.size, 0, group + ':' + tone + ':' + [...missing].join(' / '));
    assert.equal(remaining, 0, group);
  }
});

test('16 result groups each add 404 unique situation-specific authored variants without changing meme pools', () => {
  assert.equal(groups.length, 16);
  const addedPerTone = { roast: 184, net: 80, dry: 60, hot: 40, normal: 40 } as const;
  const added = new Set<string>();
  const prior = new Set<string>([...Object.values(legacy).flat(), ...memeQuotes.map(quote => quote.text)]);
  for (const group of groups) for (const [tone, count] of Object.entries(addedPerTone)) {
    const lines = commentTones[group][tone as Tone];
    assert.ok(lines.length > count);
    for (const line of lines.slice(0, -count)) prior.add(line);
  }
  for (const group of groups) for (const [tone, count] of Object.entries(addedPerTone)) {
    for (const line of commentTones[group][tone as Tone].slice(-count)) {
      assert.ok(!prior.has(line), 'new line duplicates prior wording: ' + line);
      assert.ok(!added.has(line), 'duplicate expansion line: ' + line);
      assert.ok(line.length >= 8 && line.length <= 150);
      assert.doesNotMatch(line, /[\r\n]|@everyone|@here|<@|https?:\/\//);
      assert.equal(line.includes('{streak}'), group.includes('streak'), group + ':' + line);
      added.add(line);
    }
  }
  assert.equal(added.size, 6464);
  assert.equal(prior.size, 1649);
  assert.equal(new Set(Object.values(commentPools).flat()).size, 8113);
});
test('tone and wording remain stable on refetches and authored streaks use actual counts', () => {
  for (const group of ['losing_streak', 'long_losing_streak', 'winning_streak', 'long_winning_streak'] as CommentGroup[]) {
    for (let n = 0; n < 30; n++) {
      const id = 'same-match-' + n;
      const first = resultComment(id, 'same-player', group, 6);
      assert.equal(resultComment(id, 'same-player', group, 6), first);
      if (selectedTone(id, 'same-player', group) !== 'meme') assert.match(first, /6(?:連|回)/);
      assert.doesNotMatch(first, /\{streak\}|@everyone|@here/);
    }
  }
  const completion = resultComment('same-match', '@everyone', 'completed');
  assert.doesNotMatch(completion, /@everyone|@here|<@|\d+連勝|\d+連敗/);
});

test('meme quotations have traceable evidence and invented continuations are absent from all pools', () => {
  assert.equal(catalogue.schemaVersion, 1);
  assert.equal(new Set(memeQuotes.map(quote => quote.id)).size, memeQuotes.length);
  assert.equal(new Set(memeQuotes.map(quote => quote.text)).size, memeQuotes.length);
  assert.deepEqual(memeQuotes.filter(quote => quote.source === 'yokatta').map(quote => quote.text), [
    '良かったこの距離で', '兄さん…あかーん！', 'やめろ！そこは…', 'しばくぞ！', 'そこはあかんゆーとるやろ',
  ]);
  for (const quote of memeQuotes) {
    const source = (catalogue.sources as Record<string, { url: string; verification: string; note: string }>)[quote.source];
    assert.ok(source, quote.id);
    assert.match(source.url, /^https:\/\//);
    assert.ok(['secondary-transcription', 'secondary-usage-record'].includes(source.verification));
    assert.ok(source.note.length > 0);
    assert.doesNotMatch(quote.text, /\{streak\}|[\r\n]|https?:\/\/|<@|@everyone|@here/);
    assert.ok(quote.groups.length > 0);
    for (const group of quote.groups) assert.ok(groups.includes(group as CommentGroup));
  }
  const plainQuotes = new Set(memeQuotes.map(quote => quote.text));
  for (const line of Object.values(commentPools).flat()) {
    if (line.includes('良かったこの距離で') || line.includes('うおw')) assert.ok(plainQuotes.has(line), line);
  }
});

test('selected meme messages stay verbatim even during streaks, with no count, extra line or authored suffix', () => {
  const seen = new Set<string>();
  for (const group of groups) for (let n = 0; n < 12000; n++) {
    const id = 'verbatim-' + n;
    if (selectedTone(id, 'test-player', group) !== 'meme') continue;
    const text = resultComment(id, 'test-player', group, 99).split('\n💬 ')[1];
    const quote = memeQuotes.find(candidate => text === candidate.text);
    assert.ok(quote, text);
    assert.ok(quote.groups.includes(group));
    assert.equal(resultComment(id, 'test-player', group, 100).split('\n💬 ')[1], text);
    seen.add(quote.id);
  }
  assert.deepEqual([...seen].sort(), memeQuotes.map(quote => quote.id).sort());
});

test('wins are roasted like losses: the sharp tones dominate while every tone can still appear',()=>{
  for(const group of winningCommentGroups){
    let sharp=0;const seen=new Set<Tone>();
    for(let n=0;n<5000;n++){
      const tone=selectedTone('winning-weight-'+n,'fixture',group);seen.add(tone);
      if(['roast','net','dry'].includes(tone))sharp++;
    }
    assert.ok(sharp/5000>=0.88&&sharp/5000<=0.96,group+':'+sharp);
    assert.equal(seen.size,6);
  }
});

test('wins and losses keep verbatim memes rare (about 6%) and almost everything sharp; other results stay mixed',()=>{
 for(const group of groups){
  let memes=0,sharp=0;
  for(let n=0;n<10000;n++){
   const tone=selectedTone('meme-frequency-'+n,'fixture',group);
   if(tone==='meme')memes++;
   if(['roast','net','dry'].includes(tone))sharp++;
  }
  const taunting=losingCommentGroups.includes(group)||winningCommentGroups.includes(group);
  if(taunting){assert.ok(memes/10000>=0.04&&memes/10000<=0.08,group+':'+memes);assert.ok(sharp/10000>=0.88&&sharp/10000<=0.96,group+':'+sharp);}
  else assert.ok(memes/10000>=0.27&&memes/10000<=0.33,group+':'+memes);
 }
});

test('a result gets three different comment lines, stable on refetch, the first being the one chosen before', () => {
  for (const group of groups) for (let n = 0; n < 300; n++) {
    const id = 'three-' + n, text = resultComment(id, 'test-player', group, 4), lines = text.split('\n💬 ').slice(1);
    assert.equal(lines.length, 3, text);assert.equal(new Set(lines).size, 3);assert.ok(text.startsWith('\n💬 '));
    assert.equal(resultComment(id, 'test-player', group, 4), text);
  }
});
