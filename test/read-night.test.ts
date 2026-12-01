import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readNight } from '../src/digest/read-night.js';

const night = '2026-10-28';
const sampleRuns = fileURLToPath(new URL('../runs/', import.meta.url));

it('reads the five jobs from October 28 and counts the truncated line', () => {
  const digest = readNight(sampleRuns, night);
  expect(digest?.badLines).toBe(1);
  expect(digest?.counts).toEqual({ ok: 10, retry: 4, fail: 1 });
  expect(digest?.rows.map((row) => row.job)).toEqual([
    'digest/render', 'fixtures/refresh', 'lane/sync', 'notes/backup', 'rig/rotate-logs',
  ]);
  expect(digest?.rows[0].owner).toBeNull();
  expect(digest?.rows[1]).toMatchObject({
    runs: 4, retries: 3, lastStatus: 'ok', lastError: 'upstream 503',
  });
});

describe('nightly log input', () => {
  let scratch: string;
  let runsDir: string;
  beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), 'rig-reader-'));
    runsDir = join(scratch, 'runs');
    mkdirSync(runsDir);
  });
  afterEach(() => rmSync(scratch, { recursive: true, force: true }));

  it('distinguishes empty and missing files and rejects path traversal', () => {
    expect(readNight(runsDir, night)).toBeNull();
    writeFileSync(join(scratch, night + '.jsonl'), '');
    expect(readNight(runsDir, '../' + night)).toBeNull();
    writeFileSync(join(runsDir, night + '.jsonl'), ' \r\n\n');
    expect(readNight(runsDir, night)).toEqual({
      night, rows: [], badLines: 0, counts: { ok: 0, retry: 0, fail: 0 },
    });
  });

  it('groups by job and preserves original timestamps and the most recent error', () => {
    const job = 'sync';
    const events = [
      { job, owner: null, status: 'ok', at: '2026-10-28T07:00:00+01:00' },
      { job, owner: 'lane', status: 'retry', at: '2026-10-28T05:30:00Z', error: 'still busy' },
      { job, owner: 'lane', status: 'fail', at: '2026-10-28T07:00:00+02:00', error: 'busy' },
    ];
    writeFileSync(join(runsDir, night + '.jsonl'), events.map((e) => JSON.stringify(e)).join('\r\n'));
    expect(readNight(runsDir, night)?.rows).toEqual([{
      job, owner: null, runs: 3, retries: 1, hadFailure: true, lastStatus: 'ok',
      lastError: 'still busy', firstAt: events[2].at, lastAt: events[0].at,
    }]);
  });

  it('counts invalid records and continues at the next line', () => {
    const event = { at: '2026-10-28T12:15:00Z', job: 'backup', status: 'ok', owner: null };
    const records = [
      null, [], {}, { ...event, job: ' ' }, { ...event, owner: 42 }, { ...event, at: 'noon' },
      { ...event, status: 'waiting' }, { ...event, error: false },
    ];
    const lines = ['{', ...records.map((e) => JSON.stringify(e)), '', JSON.stringify(event)];
    writeFileSync(join(runsDir, night + '.jsonl'), lines.join('\n'));
    const digest = readNight(runsDir, night);
    expect(digest?.badLines).toBe(records.length + 1);
    expect(digest?.rows).toHaveLength(1);
    expect(digest?.counts).toEqual({ ok: 1, retry: 0, fail: 0 });
  });
});
