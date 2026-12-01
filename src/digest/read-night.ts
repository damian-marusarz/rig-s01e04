import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DigestRow, ReadNight, RunStatus } from './types.js';

type RunEvent = {
  at: string;
  time: number;
  job: string;
  owner: string | null;
  status: RunStatus;
  error?: string;
};

function parseEvent(line: string): RunEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null ||
      !('at' in value) || typeof value.at !== 'string' ||
      !('job' in value) || typeof value.job !== 'string' || value.job.trim() === '' ||
      !('owner' in value) || (value.owner !== null && typeof value.owner !== 'string') ||
      !('status' in value)) {
    return null;
  }
  const { at, job, owner, status } = value;
  const error = 'error' in value ? value.error : undefined;
  if (status !== 'ok' && status !== 'retry' && status !== 'fail') return null;
  if (error !== undefined && typeof error !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(at)) return null;
  const time = Date.parse(at);
  return Number.isFinite(time) ? { at, time, job, owner, status, error } : null;
}

export const readNight: ReadNight = (runsDir, night) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) return null;
  let log: string;
  try {
    log = readFileSync(join(runsDir, night + '.jsonl'), 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }

  let badLines = 0;
  const events: RunEvent[] = [];
  for (const line of log.split('\n')) {
    if (line.trim() === '') continue;
    const event = parseEvent(line);
    if (event === null) badLines++;
    else events.push(event);
  }

  const counts = { ok: 0, retry: 0, fail: 0 };
  const jobs = new Map<string, DigestRow>();
  // Stable sorting makes file order the tie-breaker for simultaneous events.
  for (const event of events.sort((a, b) => a.time - b.time)) {
    const { at, job, owner, status, error } = event;
    const row = jobs.get(job) ?? {
      job, owner, runs: 0, retries: 0, hadFailure: false, lastStatus: status,
      lastError: null, firstAt: at, lastAt: at,
    };
    row.runs++;
    if (status === 'retry') row.retries++;
    if (status === 'fail') row.hadFailure = true;
    if (error !== undefined) row.lastError = error;
    row.lastAt = at;
    row.lastStatus = status;
    row.owner = owner;
    counts[status]++;
    jobs.set(job, row);
  }

  const rows = [...jobs.keys()].sort().map((job) => jobs.get(job)!);
  return { night, rows, badLines, counts };
};
