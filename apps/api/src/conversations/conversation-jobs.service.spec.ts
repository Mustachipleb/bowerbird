import { describe, expect, it, jest } from "@jest/globals";

import {
  CONVERSATION_ARCHIVE_JOB,
  CONVERSATION_PURGE_JOB,
  ConversationJobsService,
} from "./conversation-jobs.service.js";

/**
 * Conversation retention job registration (M4): the two schedules +
 * work-handler wiring around pg-boss. Same load-bearing constraints as
 * the matching jobs (pinned by matching-jobs.service.spec.ts): the queue
 * row must exist before schedule() (createQueue → work → schedule) and
 * queue names reject colons. The integration suites force
 * JOBS_ENABLED=false, so only this spec exercises the real path.
 */

interface FakeBoss {
  createQueue: (name: string) => Promise<void>;
  work: (name: string, handler: () => Promise<unknown>) => Promise<string>;
  schedule: (name: string, cron: string, data: object | null, options: object) => Promise<void>;
}

function makeBoss() {
  const calls: string[] = [];
  const handlers = new Map<string, () => Promise<unknown>>();
  const boss: FakeBoss = {
    createQueue: async (name) => {
      calls.push(`createQueue:${name}`);
    },
    work: async (name, handler) => {
      calls.push(`work:${name}`);
      handlers.set(name, handler);
      return `sub-${name}`;
    },
    schedule: async (name, cron, _data, options) => {
      calls.push(`schedule:${name}:${cron}:${JSON.stringify(options)}`);
    },
  };
  return { boss, calls, handlers };
}

function makeService(boss: FakeBoss | null) {
  const archiveInactive = jest.fn(async () => ({ archived: 0 }));
  const purgeArchived = jest.fn(async () => ({ purged: 0 }));
  const pgBoss = { ready: async () => boss } as never;
  const conversations = { archiveInactive, purgeArchived } as never;
  const service = new ConversationJobsService(pgBoss, conversations);
  return { service, archiveInactive, purgeArchived };
}

describe("ConversationJobsService.onModuleInit", () => {
  it("registers nothing when jobs are disabled (JOBS_ENABLED=false)", async () => {
    const { service } = makeService(null);
    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });

  it("creates the queues, then the workers, then the schedules — pg-boss 12 order", async () => {
    const { boss, calls } = makeBoss();
    const { service } = makeService(boss);
    await service.onModuleInit();

    expect(calls[0]).toBe(`createQueue:${CONVERSATION_ARCHIVE_JOB}`);
    expect(calls[1]).toBe(`work:${CONVERSATION_ARCHIVE_JOB}`);
    expect(calls[2]).toMatch(new RegExp(`^schedule:${CONVERSATION_ARCHIVE_JOB}:30 4 \\* \\* \\*:`));
    expect(calls[3]).toBe(`createQueue:${CONVERSATION_PURGE_JOB}`);
    expect(calls[4]).toBe(`work:${CONVERSATION_PURGE_JOB}`);
    expect(calls[5]).toMatch(new RegExp(`^schedule:${CONVERSATION_PURGE_JOB}:0 5 \\* \\* \\*:`));
    // Both schedules pin Europe/Brussels (product decision 2026-12-26).
    expect(calls[2]).toContain('"tz":"Europe/Brussels"');
    expect(calls[5]).toContain('"tz":"Europe/Brussels"');
    // pg-boss 12 rejects colons in queue names (/^[\w.\-/]+$/).
    for (const name of [CONVERSATION_ARCHIVE_JOB, CONVERSATION_PURGE_JOB]) {
      expect(name).not.toContain(":");
      expect(name).toMatch(/^[\w.\-/]+$/);
    }
  });

  it("the handlers run the idempotent retention passes and never throw", async () => {
    const { boss, handlers } = makeBoss();
    const { service, archiveInactive, purgeArchived } = makeService(boss);
    // A failing pass must not crash the worker — the retry re-runs the
    // idempotent pass safely.
    archiveInactive.mockRejectedValue(new Error("db hiccup"));
    await service.onModuleInit();

    await expect(handlers.get(CONVERSATION_ARCHIVE_JOB)!()).resolves.toBeUndefined();
    await expect(handlers.get(CONVERSATION_PURGE_JOB)!()).resolves.toBeUndefined();
    expect(archiveInactive).toHaveBeenCalledTimes(1);
    expect(purgeArchived).toHaveBeenCalledTimes(1);
  });
});
