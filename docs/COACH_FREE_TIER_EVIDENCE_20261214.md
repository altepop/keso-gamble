# PR #950 — offline capacity evidence and priority 1 planned stop (2026-12-14 JST)

Evidence source HEAD 50f35e99da30daf4deb6c1f1053c578e2403d178. Draft, unmerged. Previous CI 8 success, 4 skip, 0 failure; deploy skipped. This is a documentation-only evidence record, not a new implementation or activation.

## Offline capacity and exact equivalence
[Final CI log](https://github.com/altepop/keso-gamble/actions/runs/49058529030/job/150904358073), [artifact 16653070331](https://github.com/altepop/keso-gamble/actions/runs/49058529030/artifacts/16653070331), upload 74048 B. Re-parsed all five fixture logs; artifact ZIP not independently re-parsed.

| Fixture | Scan rows/pages | Verified oracle/actual | Exact full report + projection finishes | Max scan logical B | Max finish logical B |
|---|---:|---:|---:|---:|---:|
| sparse | 250/14 | 250/250 | 10/10 | 196918 | 195942 |
| dense | 250/14 | 250/250 | 10/10 | 197159 | 196183 |
| mixed | 250/14 | 227/227 | 10/10 | 194361 | 209757 |
| dual-mixed | 250/14 | 195/195 | 4/4 | 173409 | 188916 |
| dual-diverse | 250/14 | 195/195 | 4/4 | 239756 | 255430 |

5/5 scans, 38/38 six-stage finishes; fixed oracle 75dc6293 full JSON and projected JSON exact, zero failed cases. Finish repeats reuse the fixture scan checkpoint, not 38 independent complete jobs. Two dual fixtures select 250 from 520, with 35 overlapping owned-account matches. Max logical 255430 / 262144 B; remaining 6714 B (2.56%). Max finish wire 39138 B.

| Stage | dual-diverse baseline logical B | split logical B | baseline max host ms | split max host ms |
|---|---:|---:|---:|---:|
| F1 |255430|255430|8.978|9.215|
| F2 |235603|250499|27.514|13.308|
| F3 |204711|234397|12.079|9.303|
| F4 |203832|203832|12.229|14.352|
| F5 |249761|249761|11.240|15.184|
| F6 |249761|249761|12.987|12.226|

Original scan counterexample 267757 B; subsequent F1 counterexample 275215 B; deferred evaluation reconstruction then exposed F2 baseline 482216 B / split 398362 B, each 2/2 stopped ([prior run](https://github.com/altepop/keso-gamble/actions/runs/49058114314)). Final stage reduction uses canonical sparse round counters with exact reconstruction of derived fields. Synthetic capacity result only; actual Worker CPU, authentication, durable replay/conflict, all-job 27 requests/419 rows remain unproven. Host CPU above 10 ms is not discarded.

## Priority 1: additional independent evidence exploration

- [D1 Usage API](https://developers.cloudflare.com/api/d1/insights/methods/databases/): billing-source batch aggregates include successes/failures/import/export. Window is inclusive/exclusive, at most 31 days, 90-day lookback, max 1000 unpaginated entries, zero-usage DB omitted, ingestion delay. Match UUID; absence is not automatically zero. [Per-statement estimates](https://developers.cloudflare.com/api/d1/insights/methods/queries/) are sampled.
- New fence candidate: reconstruct historic authorization graph. [Account token list](https://developers.cloudflare.com/api/accounts/tokens/methods/list/) may expose only self-created tokens; [user token list](https://developers.cloudflare.com/api/user/tokens/methods/list/) is separate; [Workers authorization](https://developers.cloudflare.com/workers/authorization/) includes member/group/token grants. Current lists alone cannot attest all actors, historic permissions, existing bindings, DDL/restore. [Audit Logs v2](https://developers.cloudflare.com/fundamentals/account/account-security/audit-logs/) combination still needs completeness and old seal linkage. No account API access or permission changes attempted.
- Local SQLite negative control actually executed: initial rows (1,aaa),(2,bbb),(3,ccc); same parameterized UPDATE t SET body=? WHERE id=?, value xxx, expected id=1 vs alternate id=3. Both affected=1, total_changes delta=1, page_count=2, COUNT=3, PK SHA256 a36b1f2c3f84522dd1005145646617d7054c0851e97c72a039c0bdfac9fa07f3. Content SHA256 expected c21cdf21bb0401c459512b423a6c67e96ccde46c3131c5d64853d11b4f81aa8c vs alternate f3ee6497b3410de040ddaaaad87b085afc76980fc51c5cff46cf1164a0371bbf. This is a local counterexample, not actual D1 billing measurement. Counts and SQL template do not distinguish allowed from other mutations; zero counts still require full coverage including DDL/restore, boundary, ingestion closure and atomic linkage.

## Decision
Priority 1 NOT PROVEN. 101444 / 20000 reads; 94883 full comparisons + 6561 other; remaining alternative 13439; excess 81444. New remote D1 reads/writes zero. Planned stop pending integrity proof, not simply daily free quota reset. Resume only with old-seal-linked full change evidence or historically complete exclusive fence, passing missing/other-writer/ABA/DDL/restore controls and alternative reads <=13439. No claim of absolute nonexistence of evidence. Stop criteria 0/4. Rep1 no retry, rep2/3 stopped, remote generation/calibration stopped. No production migration, switch, position collection restart, billing, production D1 write, reseed, external account or approval request. Draft remains. PR body update returned success but immediate readback lacked the added section; this documentation-only commit is a fallback, not a claim that PR body persistence succeeded.
