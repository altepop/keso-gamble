import type {PachinkoEnv} from './pachinko-api.ts';

interface Owner {guild: string; user: string}
interface HistoryRow {
  sessionId: string; settledAt: number; startedAt: number; durationMs: number;
  loanKp: number; exchangeKp: number; netKp: number; fired: number; spins: number;
}
const zero = {sessions: 0, loanKp: 0, exchangeKp: 0, netKp: 0, durationMs: 0, fired: 0, spins: 0};
const fields = 'loan_kp AS loanKp,exchange_kp AS exchangeKp,net_kp AS netKp,duration_ms AS durationMs,fired,spins';
const select = 'SELECT session_id AS sessionId,at AS settledAt,started_at AS startedAt,'+fields+
  ' FROM pachinko_settled_records WHERE guild=? AND user=?';

function cursor(value: string) {
  const match = /^(\d{1,16}):([0-9a-f-]{36})$/.exec(value);
  return match && Number.isSafeInteger(Number(match[1])) ? {time: Number(match[1]), id: match[2]} : null;
}

export async function pachinkoRecordsApi(request: Request, env: PachinkoEnv, owner: Owner,
  reply: (body: unknown, status?: number) => Response): Promise<Response> {
  if (request.method !== 'GET') return reply({error: 'この操作は使用できません。'}, 405);
  const url = new URL(request.url);
  if (url.pathname.endsWith('/stats')) {
    const totals = await env.DB.prepare('SELECT sessions,'+fields+' FROM pachinko_totals WHERE guild=? AND user=?')
      .bind(owner.guild, owner.user).first<typeof zero>();
    return reply({totals: totals ?? zero});
  }
  const rawLimit = url.searchParams.get('limit');
  const limit = rawLimit === null ? 20 : Number(rawLimit);
  const rawCursor = url.searchParams.get('cursor');
  const before = rawCursor === null ? null : cursor(rawCursor);
  if ((rawLimit !== null && !/^\d{1,2}$/.test(rawLimit)) || !Number.isInteger(limit) ||
      limit < 1 || limit > 30 || (rawCursor !== null && !before)) {
    return reply({error: '履歴ページの指定を確認してください。'}, 400);
  }
  const order = ' ORDER BY at DESC,session_id DESC LIMIT ?';
  const query = before ?
    env.DB.prepare(select+' AND (at,session_id)<(?,?)'+order).bind(owner.guild, owner.user, before.time, before.id, limit+1) :
    env.DB.prepare(select+order).bind(owner.guild, owner.user, limit+1);
  const {results} = await query.all<HistoryRow>();
  const items = results.slice(0, limit);
  const last = items.at(-1);
  return reply({items, nextCursor: results.length > limit && last ? last.settledAt+':'+last.sessionId : null});
}
