const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');

const forbiddenPath = /(?:^|\/)(?:\.env(?!\.example$)(?:\.|$)|\.dev\.vars(?:\.|$)|\.vercel\/|\.wrangler\/|\.private-fixtures\/|private-data\/|private-paisa-sms\/|local\.properties$|worker\.wrangler\.toml$|test-results\/|sms-[^/]+\.xml$)|\.(?:jks|keystore|p12|pfx|apk|aab|paisabackup|sqlite3?|db(?:-wal|-shm)?)$/i;
const checks = [
  ['private signing key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
  ['credential token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AIza[A-Za-z0-9_-]{35}|GOCSPX-[A-Za-z0-9_-]{15,})\b/],
  ['deployment-specific Google client ID', /\b\d{6,}-[a-z0-9]{15,}\.apps\.googleusercontent\.com\b/i],
  ['absolute user directory', /(?:[a-z]:[\\/]+Users[\\/]+|\/(?:Users|home)\/)[a-z0-9._-]+[\\/]/i],
  ['SMS backup', /<sms\s+protocol="[^"]*"\s+address="/i]
];

function inspect(text) {
  return checks.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

const issues = new Set();
if (process.argv[2] === '--message') {
  for (const label of inspect(readFileSync(process.argv[3], 'utf8'))) issues.add(label);
} else {
  const entries = execFileSync('git', ['ls-files', '--stage', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const entry of entries) {
    const separator = entry.indexOf('\t');
    const [mode, hash, stage] = entry.slice(0, separator).split(' ');
    const file = entry.slice(separator + 1);
    if (stage !== '0' || mode === '160000') issues.add('unresolved file or external Git submodule');
    if (forbiddenPath.test(file)) issues.add('private file type or directory');
    if (mode === '160000') continue;
    const data = execFileSync('git', ['cat-file', 'blob', hash], { maxBuffer: 20 * 1024 * 1024 });
    if (!data.includes(0)) for (const label of inspect(data.toString('utf8'))) issues.add(label);
  }
}
if (issues.size) {
  console.error('Public-source check failed. Review staged content or the commit message locally.');
  for (const issue of issues) console.error('- ' + issue);
  process.exitCode = 1;
} else {
  console.log('Public-source checks passed.');
}
