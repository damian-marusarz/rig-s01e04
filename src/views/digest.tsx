import type { DigestNight } from '../digest/types.js';

export function Digest({ digest }: { digest: DigestNight }) {
  return (
    <>
      <h1>digest · {digest.night}</h1>
      <p>bad lines: {digest.badLines}</p>
      {digest.rows.length === 0 ? (
        <p class="mute">nothing ran</p>
      ) : (
        <div class="digest-table" role="region" aria-label="Job runs" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">job</th>
                <th scope="col">owner</th>
                <th scope="col">runs</th>
                <th scope="col">retries</th>
                <th scope="col">last status</th>
                <th scope="col">last error</th>
                <th scope="col">first run</th>
                <th scope="col">last run</th>
              </tr>
            </thead>
            <tbody>
              {digest.rows.map((row) => (
                <tr key={row.job}>
                  <th scope="row">{row.job}</th>
                  <td>{row.owner ?? '—'}</td>
                  <td>{row.runs}</td>
                  <td>
                    {row.retries >= 3 ? (
                      <strong class="warn">{row.retries} (high)</strong>
                    ) : row.retries}
                  </td>
                  <td>
                    {row.lastStatus === 'fail' ? (
                      <strong class="warn">fail</strong>
                    ) : row.lastStatus}
                    {row.hadFailure && row.lastStatus !== 'fail' && (
                      <strong class="warn"> (earlier failure)</strong>
                    )}
                  </td>
                  <td>{row.lastError ?? '—'}</td>
                  <td><time dateTime={row.firstAt}>{row.firstAt}</time></td>
                  <td><time dateTime={row.lastAt}>{row.lastAt}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
