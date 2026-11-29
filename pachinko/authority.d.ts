export type Route = 'left' | 'right';
export interface AuthorityGame {
  mode: 'normal' | 'st' | 'time-short' | 'residual';
  phase: 'idle' | 'drawn' | 'round';
  remaining: number;
  awardedBalls: number;
  resolvedSpins: number;
  holds: Record<Route, number[]>;
  pending: {holdId: number; outcome: 'miss' | 'jackpot'} | null;
  lastResult: {holdId: number; outcome: 'miss' | 'jackpot'} | null;
  round: {number: number; entries: number; closesAtMs: number} | null;
}
export interface AuthoritySnapshot {
  atMs: number;
  shotSeq: number;
  nextShotAt: number;
  pending: {landsAtMs: number}[];
  game: AuthorityGame;
}
interface Frame { state: AuthoritySnapshot }
export function createPachinkoAuthority(
  bundle: unknown, policy: unknown, table: unknown, sample: (domain: number) => number,
): {
  start(atMs: number): AuthoritySnapshot;
  submit(state: AuthoritySnapshot, command: {seq: number; route: Route; power: number}, atMs: number): Frame;
  advance(state: AuthoritySnapshot, atMs: number): Frame;
  draw(state: AuthoritySnapshot, atMs: number): Frame;
  resolve(state: AuthoritySnapshot, atMs: number): Frame;
};
