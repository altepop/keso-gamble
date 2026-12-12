// Stage 1 initial route: preserve the existing trigger exactly.
// Candidate multi-cron/DO/Queue routes must be added explicitly after proof.
export const LEGACY_CRON='* * * * *' as const;
export type CronRoute='legacy';
export function resolveCronRoute(cron:unknown):CronRoute|null {
 return cron===LEGACY_CRON?'legacy':null;
}
