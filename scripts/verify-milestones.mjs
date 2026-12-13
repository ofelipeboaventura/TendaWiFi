// Verify staged portable copies without launching any production application.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { githubClient, repository } from './lib/github-api.mjs';
import { getCurrentFuseWire } from '@electron/fuses';
import { createRequire } from 'node:module';
const asar = createRequire(import.meta.url)('@electron/asar');
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = read('docs/releases.json');
const api = process.argv.includes('--remote') ? githubClient() : null;
const base = '/repos/' + repository + '/releases';
const remote = api ? await api(base + '?per_page=100') : null;
const versions = ['0.5.5', '0.6.0', '0.7.0', '0.8.0', '0.9.0', '1.0.0', '1.1.0', '1.1.1'];
for (const version of versions) {
  const report = manifest.releases.find((r) => r.version === version);
  const dir = join('release', version);
  const asset = 'TendaWiFi-' + version + '-win-x64.exe';
  const publish = join(dir, 'publish');
  const portable = 'TendaWiFi-' + version + '.exe';
  const packageReport = read(join(publish, 'release.json'));
  if (!report || report.sha256 !== packageReport.sha256 || packageReport.version !== version)
    throw Error('Manifest mismatch ' + version);
  for (const file of [portable, join(dir, asset), join(publish, asset)])
    if ((await digest(file)) !== report.sha256) throw Error('Changing package ' + version);
  const archive = join(dir, 'win-unpacked', 'resources', 'app.asar');
  const entries = asar.listPackage(archive).map((p) => p.replaceAll('\\', '/').replace(/^\//, ''));
  if (
    entries.some(
      (p) =>
        !/^(?:out|dist|dist\/assets|resources|resources\/(?:icon|tray)\.png|out\/[^/]+\.cjs|dist\/(?:index\.html|assets\/[^/]+)|package\.json)$/.test(
          p,
        ),
    )
  )
    throw Error('Unexpected ASAR files');
  if (JSON.parse(asar.extractFile(archive, 'package.json')).version !== version)
    throw Error('Invalid ASAR version');
  const fuse = await getCurrentFuseWire(join(dir, 'win-unpacked', 'Tenda WiFi Desktop.exe'));
  for (const [idx, expected] of Object.entries({ 0: 48, 1: 49, 2: 48, 3: 48, 4: 49, 5: 49, 7: 48 }))
    if (fuse[idx] !== expected) throw Error('Unexpected fuse ' + idx);
  const result = read(join('artifacts', 'v' + version, 'smoke-' + version + '-asar.json'));
  if (!result.success || result.version !== version || result.errors.length)
    throw Error('Desktop verification failed ' + version);
  if (remote) {
    const releases = remote.filter((r) => r.tag_name === 'v' + version);
    const posted = releases[0];
    if (
      releases.length !== 1 ||
      posted.draft ||
      posted.prerelease ||
      posted.assets.length !== 4 ||
      !posted.body.includes(report.sha256)
    )
      throw Error('Release metadata mismatch ' + version);
    for (const file of [asset, 'SHA256SUMS.txt', 'COMO-USAR.txt', 'release.json']) {
      const entry = posted.assets.find((a) => a.name === file);
      if (
        !entry ||
        entry.state !== 'uploaded' ||
        entry.digest !== 'sha256:' + (await digest(join(publish, file)))
      )
        throw Error('Remote mismatch ' + version + ' ' + file);
    }
  }
  console.log(
    version,
    result.checks.length,
    'desktop checks, hashes and ASAR OK',
    remote ? '· 4 GitHub assets verified' : '',
  );
}
if (api) {
  const latest = await api(base + '/latest');
  if (latest.tag_name !== 'v' + manifest.latest) throw Error('Unexpected latest release ' + latest.tag_name);
  console.log('Latest release', latest.html_url);
}
