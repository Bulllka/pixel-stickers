// Випуск нової версії на GitHub без гонки створення релізу:
//  1) створює чернетку релізу vX.Y.Z (якщо її ще немає);
//  2) electron-builder збирає й вантажить файли саме в цю чернетку;
//  3) перевіряє, що є інсталятор, blockmap і latest.yml, і лише тоді публікує реліз.
// Програми бачать реліз тільки коли він повний. Потрібен GH_TOKEN.
const { execSync } = require('node:child_process');
const pkg = require('../package.json');

const { owner, repo } = pkg.build.publish[0];
const tag = 'v' + pkg.version;
const token = process.env.GH_TOKEN;
if (!token) {
  console.error('Потрібен GH_TOKEN (наприклад: $env:GH_TOKEN = gh auth token)');
  process.exit(1);
}

const api = async (method, url, body) => {
  const res = await fetch('https://api.github.com/repos/' + owner + '/' + repo + url, {
    method,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'pixel-stickers-release' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
  return res.status === 404 ? null : res.json();
};

(async () => {
  const all = await api('GET', '/releases?per_page=30');
  let rel = all.find((r) => r.tag_name === tag);
  if (rel && !rel.draft) throw new Error(`Реліз ${tag} уже опублікований — підніми version у package.json`);
  if (!rel) {
    rel = await api('POST', '/releases', { tag_name: tag, name: pkg.version, target_commitish: 'main', draft: true });
    console.log('чернетка створена:', tag);
  }

  execSync('npm run icon && electron-builder --win nsis --publish always', { stdio: 'inherit' });

  const assets = (await api('GET', `/releases/${rel.id}/assets?per_page=100`)).map((a) => a.name);
  const need = ['latest.yml', `Pixel-Stickers-Setup-${pkg.version}.exe`, `Pixel-Stickers-Setup-${pkg.version}.exe.blockmap`];
  const missing = need.filter((n) => !assets.includes(n));
  if (missing.length) throw new Error('У чернетці бракує: ' + missing.join(', ') + ' — реліз НЕ опубліковано');

  await api('PATCH', `/releases/${rel.id}`, { draft: false, make_latest: 'true' });
  console.log('опубліковано:', `https://github.com/${owner}/${repo}/releases/tag/${tag}`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
