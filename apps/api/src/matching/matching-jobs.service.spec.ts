import { describe, expect, it, jest } from "@jest/globals";
import type { Job } from "pg-boss";

import { DAILY_SETS_JOB, MatchingJobsService } from "./matching-jobs.service.js";
import { brusselsDay } from "./brussels-day.js";

/**
 * Matching job registration (M3): the schedule + work-handler wiring around
 * pg-boss. The registration order is load-bearing — pg-boss 12's `schedule`
 * table has a foreign key onto `queue.name`, and `work()` does not create a
 * queue, so `createQueue()` (idempotent) must run before `schedule()`; queue
 * names also reject colons. The integration suites force `JOBS_ENABLED=false`,
 * so only this spec exercises the real path (the browser e2e stack caught the
 * original ordering/name bugs).
 */

interface FakeBoss {
  createQueue: (name: string) => Promise<void>;
  work: (name: string, handler: (jobs: Job<unknown>[]) => Promise<unknown>) => Promise<string>;
  schedule: (name: string, cron: string, data: object | null, options: object) => Promise<void>;
}

function makeBoss() {
  const calls: string[] = [];
  let handler: ((jobs: Job<unknown>[]) => Promise<unknown>) | null = null;
  const boss: FakeBoss = {
    createQueue: async (name) => {
      calls.push(`createQueue:${name}`);
    },
    work: async (name, h) => {
      calls.push(`work:${name}`);
      handler = h;
      return "sub-1";
    },
    schedule: async (name, cron, _data, options) => {
      calls.push(`schedule:${name}:${cron}:${JSON.stringify(options)}`);
    },
  };
  return { boss, calls, getHandler: () => handler };
}

function makeService(boss: FakeBoss | null) {
  const generateForDay = jest.fn(async (_day: string) => ({ viewers: 0, rows: 0 }));
  const pgBoss = { ready: async () => boss } as never;
  const dailySets = { generateForDay } as never;
  const service = new MatchingJobsService(pgBoss, dailySets);
  return { service, generateForDay };
}

function jobWith(data?: Record<string, unknown>): Job<unknown> {
  return { id: "1", data } as Job<unknown>;
}

describe("MatchingJobsService.onModuleInit", () => {
  it("registers nothing when jobs are disabled (JOBS_ENABLED=false)", async () => {
    // ready() → null: no boss at all — the test suites drive generation
    // directly, and no registration may happen (or crash) in that mode.
    const { service } = makeService(null);
    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });

  it("creates the queue, then the worker, then the schedule — pg-boss 12 order", async () => {
    const { boss, calls } = makeBoss();
    const { service } = makeService(boss);
    await service.onModuleInit();
    // schedule()'s name is a FK onto queue.name, and work() does not create
    // a queue — createQueue() (idempotent) must come first.
    expect(calls[0]).toBe(`createQueue:${DAILY_SETS_JOB}`);
    expect(calls[1]).toBe(`work:${DAILY_SETS_JOB}`);
    expect(calls[2]).toMatch(new RegExp(`^schedule:${DAILY_SETS_JOB}:0 4 \\* \\* \\*:`));
    // The Europe/Brussels day boundary is a product decision — the schedule
    // pins the zone, not the server's.
    expect(calls[2]).toContain('"tz":"Europe/Brussels"');
    // pg-boss 12 rejects colons in queue names (/^[\w.\-/]+$/).
    expect(DAILY_SETS_JOB).not.toContain(":");
    expect(DAILY_SETS_JOB).toMatch(/^[\w.\-/]+$/);
  });

  it("the handler generates the job's day (or today when absent)", async () => {
    const { boss, getHandler } = makeBoss();
    const { service, generateForDay } = makeService(boss);
    await service.onModuleInit();

    await getHandler()!([jobWith({ day: "2026-12-26" }), jobWith()]);
    expect(generateForDay).toHaveBeenNthCalledWith(1, "2026-12-26");
    // No day in the payload → the Brussels day at run time (the scheduled
    // payload is empty by design).
    expect(generateForDay).toHaveBeenNthCalledWith(2, brusselsDay());
  });

  it("one failing batch never stalls the queue: logged, then the rest run", async () => {
    const { boss, getHandler } = makeBoss();
    const { service, generateForDay } = makeService(boss);
    await service.onModuleInit();
    generateForDay.mockRejectedValueOnce(new Error("db hiccup"));

    await expect(
      getHandler()!([jobWith({ day: "2026-12-26" }), jobWith({ day: "2026-12-27" })]),
    ).resolves.toBeUndefined();
    expect(generateForDay).toHaveBeenCalledTimes(2);
  });
});
