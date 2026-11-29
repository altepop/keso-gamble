import {createPachinkoAuthority} from '../../../pachinko/authority.js';
import type {AuthoritySnapshot, Route} from '../../../pachinko/authority.js';
import {allowedKpOperation} from './kp-operation-limit.ts';

interface Probability {numerator: number; denominator: number}
interface Economy {
  loanKp: number;
  ballsPerLoan: number;
  kpPerBall: Probability;
  sessionTimeMs: number;
  maxBalls: number;
}
interface Definition {
  bundle: {
    machine: {
      id: string; version: number; displayName: string; economy: Economy;
      lottery: {normal: Probability; high: Probability; rushEntry: Probability; stSpins: number; timeShortSpins: number};
    };
    board: {physics: {inputSteps: number; stepUs: number}};
  };
  policy: unknown;
  traces: unknown;
}
interface Owner {guild: string; user: string}
interface Shot {route: Route; power: number}
interface Stored {
  configHash: string;
  expiresAt: number;
  exchangeKp: number;
  discardedBalls: number;
  authority: AuthoritySnapshot;
}
interface SessionRow {id: string; version: number; status: 'open' | 'settled'; state: string}
interface OperationRow {request_hash: string; response: string}
type Command =
  | {action: 'start'; operationId: string}
  | {action: 'play'; operationId: string; sessionId: string; version: number; shots: Shot[]}
  | {action: 'settle'; operationId: string; sessionId: string; version: number};

export interface PachinkoEnv {
  DB: D1Database;
  KP_PACHINKO_MODE?: string;
  KP_PACHINKO_CONFIG?: string;
}

class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const invalid = () => new ApiError(400, 'パチンコの操作を確認してください。');
const conflict = () => new ApiError(409, 'パチンコの状態が更新されました。');
const sessionIdPattern = /^[0-9a-f-]{36}$/;
const modeOff = () => new ApiError(404, 'パチンコは利用できません。');

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}

function exact(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) throw invalid();
}

async function readCommand(request: Request): Promise<Command> {
  const stream = request.body?.getReader();
  if (!stream) throw invalid();
  const decoder = new TextDecoder();
  let raw = '';
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await stream.cancel();
        throw new ApiError(413, 'パチンコの操作が大きすぎます。');
      }
      raw += decoder.decode(value, {stream: true});
    }
  } finally {
    stream.releaseLock();
  }
  let input: Record<string, unknown>;
  try { input = object(JSON.parse(raw + decoder.decode())); } catch { throw invalid(); }
  const {action, operationId, sessionId, version} = input;
  if (typeof operationId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(operationId)) throw invalid();
  if (action === 'start') {
    exact(input, ['action', 'operationId']);
    return {action, operationId};
  }
  if (typeof sessionId !== 'string' || !sessionIdPattern.test(sessionId) ||
      typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) throw invalid();
  if (action === 'settle') {
    exact(input, ['action', 'operationId', 'sessionId', 'version']);
    return {action, operationId, sessionId, version};
  }
  if (action !== 'play') throw invalid();
  exact(input, ['action', 'operationId', 'sessionId', 'version', 'shots']);
  if (!Array.isArray(input.shots) || input.shots.length > 4) throw invalid();
  const shots = input.shots.map((shot: unknown) => {
    const entry = object(shot);
    exact(entry, ['route', 'power']);
    const {route, power} = entry;
    if ((route !== 'left' && route !== 'right') || typeof power !== 'number' || !Number.isSafeInteger(power)) throw invalid();
    return {route, power} as Shot;
  });
  return {action, operationId, sessionId, version, shots};
}

async function sha(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

function randomSample(domain: number) {
  const limit = Math.floor(0x100000000 / domain) * domain;
  const value = new Uint32Array(1);
  do { crypto.getRandomValues(value); } while (value[0] >= limit);
  return value[0] % domain;
}

// Keep the machine pinned for the life of all of its open sessions.
const compiled = new WeakMap<PachinkoEnv, ReturnType<typeof compileDefinition>>();
async function compileDefinition(raw: string) {
  const config = JSON.parse(raw) as Definition;
  const authority = createPachinkoAuthority(config.bundle, config.policy, config.traces, randomSample);
  return {...config, authority, hash: await sha(raw)};
}
async function configuration(env: PachinkoEnv) {
  if (!env.KP_PACHINKO_CONFIG) throw modeOff();
  let pending = compiled.get(env);
  if (!pending) {
    pending = compileDefinition(env.KP_PACHINKO_CONFIG);
    compiled.set(env, pending);
  }
  return pending;
}

function drawable(state: AuthoritySnapshot) {
  const game = state.game;
  return game.phase === 'idle' && (game.holds.left.length > 0 || (game.mode !== 'normal' && game.holds.right.length > 0));
}

function nextTime(state: AuthoritySnapshot) {
  return Math.min(state.pending[0]?.landsAtMs ?? Infinity, state.game.round?.closesAtMs ?? Infinity);
}

function progress(authority: ReturnType<typeof createPachinkoAuthority>, state: AuthoritySnapshot, through: number) {
  // One open round or a verified in-flight arrival can be advanced at a time.
  // The subsequent draw only consumes already admitted holds.
  for (let step = 0; step < 4000; step++) {
    if (state.game.phase === 'drawn') state = authority.resolve(state, state.atMs).state;
    else if (drawable(state)) state = authority.draw(state, state.atMs).state;
    else {
      const next = nextTime(state);
      if (!Number.isFinite(next) || next > through) {
        return Number.isFinite(through) ? authority.advance(state, through).state : state;
      }
      state = authority.advance(state, next).state;
    }
  }
  throw new ApiError(409, '処理中です。状態を更新してから精算してください。');
}

function balls(state: Stored, economy: Economy) {
  return economy.ballsPerLoan + state.authority.game.awardedBalls - state.authority.shotSeq - state.discardedBalls;
}

function capBalls(state: Stored, economy: Economy) {
  state.discardedBalls += Math.max(0, balls(state, economy) - economy.maxBalls);
}

function view(id: string, version: number, status: SessionRow['status'], state: Stored, economy: Economy) {
  const {game, pending, shotSeq} = state.authority;
  return {sessionId: id, version, status, expiresAt: state.expiresAt, balls: balls(state, economy),
    fired: shotSeq, inFlight: pending.length, resolvedSpins: game.resolvedSpins, mode: game.mode,
    remaining: game.remaining, holds: {left: game.holds.left.length, right: game.holds.right.length},
    lastResult: game.lastResult && {holdId: game.lastResult.holdId, outcome: game.lastResult.outcome},
    round: game.round, exchangeKp: state.exchangeKp};
}

export async function pachinkoSpecApi(env: PachinkoEnv,
  reply: (body: unknown, status?: number) => Response): Promise<Response> {
  const {bundle} = await configuration(env);
  const {machine, board} = bundle;
  const {lottery, economy} = machine;
  const probability = ({numerator, denominator}: Probability) => ({numerator, denominator});
  return reply({status: 'provisional', machine: {id: machine.id, version: machine.version, name: machine.displayName},
    lottery: {normal: probability(lottery.normal), high: probability(lottery.high), rushEntry: probability(lottery.rushEntry),
      stSpins: lottery.stSpins, timeShortSpins: lottery.timeShortSpins},
    limits: {loanKp: economy.loanKp, ballsPerLoan: economy.ballsPerLoan, kpPerBall: probability(economy.kpPerBall),
      sessionTimeMs: economy.sessionTimeMs, maxBalls: economy.maxBalls, maxSpendKp: economy.loanKp, additionalLoans: false},
    board: {powerSteps: board.physics.inputSteps}, canStart: env.KP_PACHINKO_MODE === 'active'});
}

export async function pachinkoApi(request: Request, env: PachinkoEnv, owner: Owner,
  reply: (body: unknown, status?: number) => Response, now = Date.now()): Promise<Response> {
  const mode = env.KP_PACHINKO_MODE;
  try {
    if (mode !== 'active' && mode !== 'drain') throw modeOff();
    const config = await configuration(env);
    const {economy} = config.bundle.machine;
    const {inputSteps, stepUs} = config.bundle.board.physics;
    const loadSession = (id: string | null) => id ?
      env.DB.prepare('SELECT id,version,status,state FROM pachinko_sessions WHERE guild=? AND user=? AND id=?')
        .bind(owner.guild, owner.user, id).first<SessionRow>() :
      env.DB.prepare("SELECT id,version,status,state FROM pachinko_sessions WHERE guild=? AND user=? AND status='open'")
        .bind(owner.guild, owner.user).first<SessionRow>();
    const checked = (row: SessionRow) => {
      const state = JSON.parse(row.state) as Stored;
      if (state.configHash !== config.hash) throw new ApiError(409, '開始時の機種定義が必要です。');
      return state;
    };
    if (request.method === 'GET') {
      const query = new URL(request.url).searchParams;
      const id = query.get('sessionId');
      if (id !== null && !sessionIdPattern.test(id)) throw invalid();
      const row = await loadSession(id);
      if (!row && id) throw modeOff();
      return reply({session: row ? view(row.id, row.version, row.status, checked(row), economy) : null,
        canStart: mode === 'active'});
    }
    if (request.method !== 'POST') throw new ApiError(405, 'この操作は使用できません。');
    const command = await readCommand(request);
    const hash = await sha(JSON.stringify(command));
    const receipt = () => env.DB.prepare('SELECT request_hash,response FROM pachinko_operations WHERE guild=? AND user=? AND id=?')
      .bind(owner.guild, owner.user, command.operationId).first<OperationRow>();
    const replay = (existing: OperationRow) => {
      if (existing.request_hash !== hash) throw new ApiError(409, '操作IDは別の操作に使われています。');
      return reply(JSON.parse(existing.response));
    };
    const existing = await receipt();
    if (existing) return replay(existing);
    if (command.action !== 'settle' && !await allowedKpOperation(env, owner.guild, owner.user, now)) {
      throw new ApiError(429, '時間を置いて再度お試しください。');
    }
    let id: string;
    let state: Stored;
    let version = 0;
    let status: SessionRow['status'] = 'open';
    let delta = 0;
    if (command.action === 'start') {
      if (mode !== 'active') throw new ApiError(423, '新規開始と発射は停止中です。');
      id = crypto.randomUUID();
      state = {configHash: config.hash, expiresAt: now + economy.sessionTimeMs, exchangeKp: 0, discardedBalls: 0,
        authority: config.authority.start(now)};
      delta = -economy.loanKp;
    } else {
      id = command.sessionId;
      const row = await loadSession(id);
      if (!row) throw modeOff();
      if (row.version !== command.version || row.status !== 'open') throw conflict();
      state = checked(row);
      version = row.version;
      if (command.action === 'play') {
        const shots = command.shots;
        if (shots.length && (mode !== 'active' || now >= state.expiresAt)) {
          throw new ApiError(423, '発射を停止しています。残玉は精算できます。');
        }
        const cadence = Math.ceil(Math.ceil(600000 / stepUs) * stepUs / 1000);
        const first = Math.max(state.authority.atMs, state.authority.nextShotAt, now - (shots.length - 1) * cadence);
        if (shots.length && first + (shots.length - 1) * cadence > now) throw new ApiError(429, '発射間隔を空けてください。');
        for (const [index, shot] of shots.entries()) {
          if (shot.power < 0 || shot.power >= inputSteps) throw invalid();
          const at = first + index * cadence;
          state.authority = progress(config.authority, state.authority, at);
          capBalls(state, economy);
          if (balls(state, economy) < 1) throw new ApiError(409, '持ち玉がありません。');
          try {
            state.authority = config.authority.submit(state.authority, {...shot, seq: state.authority.shotSeq + 1}, at).state;
          } catch (error) {
            if (error instanceof RangeError) throw invalid();
            throw error;
          }
        }
        state.authority = progress(config.authority, state.authority, Math.max(now, state.authority.atMs));
        capBalls(state, economy);
      } else {
        state.authority = progress(config.authority, state.authority, Infinity);
        capBalls(state, economy);
        const {numerator, denominator} = economy.kpPerBall;
        const exchange = BigInt(balls(state, economy)) * BigInt(numerator) / BigInt(denominator);
        if (exchange < 0n || exchange > BigInt(Number.MAX_SAFE_INTEGER)) throw conflict();
        state.exchangeKp = delta = Number(exchange);
        status = 'settled';
      }
    }
    const output = {session: view(id, version + 1, status, state, economy)};
    try {
      await env.DB.prepare('INSERT INTO pachinko_operations(guild,user,id,session_id,action,expected_version,request_hash,state,response,delta,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .bind(owner.guild, owner.user, command.operationId, id, command.action, version, hash,
          JSON.stringify(state), JSON.stringify(output), delta, now).run();
    } catch (error) {
      const committed = await receipt();
      if (committed) return replay(committed);
      const message = error instanceof Error ? error.message : '';
      if (message.includes('pachinko_debt_blocks_spending')) throw new ApiError(409, '借KPがある間は開始できません。');
      if (message.includes('pachinko_wallet_balance')) throw new ApiError(409, 'KP残高を確認してください。');
      if (message.includes('pachinko_version_conflict') || message.includes('pachinko_sessions.guild')) throw conflict();
      throw error;
    }
    return reply(output);
  } catch (error) {
    if (error instanceof ApiError) return reply({error: error.message}, error.status);
    return reply({error: 'パチンコを処理できませんでした。'}, 503);
  }
}
