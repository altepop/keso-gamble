// The four OAuth command registrations share Discord's limit on command writes. Each gets its own minute, two apart, so a
// release that changes several of them does not send them all at once. Every job still runs once in ten minutes.
export const COMMAND_SLOTS={music:0,rank:2,games:4,prediction:6} as const;
export const commandSlotDue=(job:keyof typeof COMMAND_SLOTS,time:number)=>Math.floor(time/60_000)%10===COMMAND_SLOTS[job];
