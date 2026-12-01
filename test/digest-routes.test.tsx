import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { DigestNight, RunStatus } from '../src/digest/types.js';

const night = '2026-10-28';

describe('digest routes', () => {
  let runsDir: string;

  beforeEach(() => {
    runsDir = mkdtempSync(join(tmpdir(), 'rig-digest-routes-'));
  });

  afterEach(() => rmSync(runsDir, { recursive: true, force: true }));

  function writeLog(contents: string) {
    writeFileSync(join(runsDir, night + '.jsonl'), contents);
  }

  function requestDigest() {
    const app = createApp({
      adapter: 'shim',
      installed: '2026-10-29T14:06:00+01:00',
      beatEverySeconds: 60,
      runsDir,
    });
    return Promise.all([
      app.request('/digest/' + night),
      app.request('/api/digest/' + night),
    ]);
  }

  it('returns 404 from both routes when the night has no file', async () => {
    const [page, api] = await requestDigest();

    expect(page.status).toBe(404);
    expect(api.status).toBe(404);
  });

  it('reports an empty file as a night when nothing ran', async () => {
    writeLog('');
    const [page, api] = await requestDigest();
    const html = await page.text();

    expect(page.status).toBe(200);
    expect(html).toMatch(/\bnothing ran\b/i);
    expect(html).not.toMatch(/<table\b|<script\b/i);
    expect(api.status).toBe(200);
    expect(await api.json()).toEqual({
      night, rows: [], badLines: 0, counts: { ok: 0, retry: 0, fail: 0 },
    });
  });

  it('renders the same ordered job rows as the JSON even when a line is malformed', async () => {
    const firstAt = night + 'T01:00:00+02:00';
    const middleAt = night + 'T01:30:00+02:00';
    const lastAt = night + 'T02:00:00+02:00';
    type Event = { job: string; owner: string | null; status: RunStatus; at: string; error?: string };
    const events: Event[] = [
      { job: 'sync', owner: 'lane', status: 'retry', at: firstAt },
      { job: 'report', owner: null, status: 'retry', at: lastAt },
      { job: 'backup', owner: 'ops', status: 'fail', at: firstAt, error: 'disk busy' },
      { job: 'sync', owner: 'lane', status: 'retry', at: middleAt },
      { job: 'report', owner: null, status: 'retry', at: firstAt },
      { job: 'backup', owner: 'ops', status: 'ok', at: lastAt },
      { job: 'sync', owner: 'lane', status: 'fail', at: lastAt },
      { job: 'report', owner: null, status: 'retry', at: middleAt },
    ];
    const lines = events.map((event) => JSON.stringify(event));
    lines.splice(1, 0, '{"at":');
    writeLog(lines.join('\n'));

    const [page, api] = await requestDigest();
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toMatch(/^text\/html\b/);
    expect(api.status).toBe(200);
    expect(api.headers.get('content-type')).toMatch(/^application\/json\b/);

    const [html, digest]: [string, DigestNight] = await Promise.all([page.text(), api.json()]);
    expect(digest).toEqual({
      night,
      badLines: 1,
      counts: { ok: 1, retry: 5, fail: 2 },
      rows: [
        {
          job: 'backup', owner: 'ops', runs: 2, retries: 0, hadFailure: true,
          lastStatus: 'ok', lastError: 'disk busy', firstAt, lastAt,
        },
        {
          job: 'report', owner: null, runs: 3, retries: 3, hadFailure: false,
          lastStatus: 'retry', lastError: null, firstAt, lastAt,
        },
        {
          job: 'sync', owner: 'lane', runs: 3, retries: 2, hadFailure: true,
          lastStatus: 'fail', lastError: null, firstAt, lastAt,
        },
      ],
    });
    expect(html).toMatch(/bad lines\s*:\s*1\b/i);
    expect(html).not.toMatch(/<script\b/i);

    const body = html.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1] ?? '';
    const renderedRows = Array.from(body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), ([, row]) =>
      Array.from(row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), ([, cell]) => cell),
    );
    expect(renderedRows.map((row) => row.length)).toEqual([8, 8, 8]);
    const cellText = renderedRows.map((row) => {
      const [job, owner, runs, retries, status, error, first, last] =
        row.map((cell) => cell.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim());
      return [job, owner, runs, retries.split(' ')[0], status.split(' ')[0], error, first, last];
    });
    expect(cellText).toEqual(digest.rows.map((row) => [
      row.job,
      row.owner ?? '—',
      String(row.runs),
      String(row.retries),
      row.lastStatus,
      row.lastError ?? '—',
      row.firstAt,
      row.lastAt,
    ]));
    expect(renderedRows[1][3]).toMatch(/<strong\b[^>]*>\s*3\b/i);
    expect(renderedRows[2][3]).not.toMatch(/<strong\b/i);
    expect(renderedRows[0][4]).toMatch(/<strong\b[^>]*>\s*\(earlier failure\)/i);
    expect(renderedRows[2][4]).toMatch(/<strong\b[^>]*>\s*fail\b/i);
  });
});
