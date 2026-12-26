import { sessionModeSQL } from './death-modes.ts';
import type { DeathMode } from './death-modes.ts';
export interface DeathSession {
  riot_id: string; session_id: string; armed_at: number; expires_at: number;
  match_id: string | null; cancelled_at: number | null;
  mode?: DeathMode;
}

/** The reservations that are not cancelled, by player and queue, read once per monitor run. */
export type OpenReservations = Map<string, Map<string, Array<Pick<DeathSession, 'match_id' | 'armed_at' | 'expires_at'>>>>;
export async function openReservations(db: D1Database): Promise<OpenReservations> {
  const open: OpenReservations = new Map();
  const rows = (await db.prepare(`SELECT s.riot_id,s.match_id,s.armed_at,s.expires_at,${sessionModeSQL} AS mode FROM death_unrated_sessions s WHERE s.cancelled_at IS NULL`)
    .all<Pick<DeathSession, 'riot_id' | 'match_id' | 'armed_at' | 'expires_at'> & { mode: string }>()).results;
  for (const { riot_id, mode, ...session } of rows) {
    const modes = open.get(riot_id) ?? new Map();
    open.set(riot_id, modes);
    modes.set(mode, [...modes.get(mode) ?? [], session]);
  }
  return open;
}
/** The same condition as claimDeathMatch, answered from that one read. A used reservation is never cancelled, so its player used to
 * cost a query for each of the last five matches every minute (27,000 a day). false is certain; true still asks the database. */
export function mayClaim(open: OpenReservations, riotId: string, mode: string, matchId: string, startedAt: number, endedAt: number): boolean {
  return Boolean(open.get(riotId)?.get(mode)?.some(s => s.match_id === matchId || (s.match_id === null && s.armed_at <= startedAt && s.expires_at >= endedAt)));
}

export async function claimDeathMatch(db: D1Database, riotId: string, matchId: string, startedAt: number, endedAt: number, mode: DeathMode = 'unrated'): Promise<boolean> {
  const session = await db.prepare(`SELECT s.* FROM death_unrated_sessions s WHERE riot_id=? AND cancelled_at IS NULL AND ${sessionModeSQL}=?
    AND (match_id=? OR (match_id IS NULL AND armed_at<=? AND expires_at>=?))
    ORDER BY (match_id IS NOT NULL) DESC,armed_at LIMIT 1`)
    .bind(riotId, mode, matchId, startedAt, endedAt).first<DeathSession>();
  if (!session) return false;
  // Already bound to this match: writing the same value again every minute only costs the daily write allowance.
  if (session.match_id === matchId) return true;
  // Cancellation during the API fetch cannot bind a match to the old reservation.
  const claimed = await db.prepare(`UPDATE death_unrated_sessions SET match_id=?
    WHERE riot_id=? AND session_id=? AND cancelled_at IS NULL AND (match_id IS NULL OR match_id=?)`)
    .bind(matchId, riotId, session.session_id, matchId).run();
  return Boolean(claimed.meta.changes);
}
