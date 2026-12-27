const fs = require('node:fs');
const path = require('node:path');

const dist = path.join(__dirname, 'dist');
const assetDir = path.join(dist, 'assets');
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const scriptMatch = html.match(/<script type="module" crossorigin src="\.\/assets\/([^"]+)"><\/script>/);
const styleMatch = html.match(/<link rel="stylesheet" crossorigin href="\.\/assets\/([^"]+)">/);
if (!scriptMatch || !styleMatch) throw new Error('Unexpected Vite output: script or stylesheet is missing.');

let script = fs.readFileSync(path.join(assetDir, scriptMatch[1]), 'utf8');
let style = fs.readFileSync(path.join(assetDir, styleMatch[1]), 'utf8');
for (const name of ['logo.png', 'intro-poster.png', 'outro-poster.png', 'logo-animated-red-loop.svg', 'logo-animated-white-loop.svg']) {
  const file = path.join(assetDir, name);
  const type = name.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  const uri = `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
  script = script.replaceAll(`./assets/${name}`, uri);
}
style = style.replace(/url\((["']?)\.\/([^)"']+\.ttf)\1\)/g, (_match, _quote, name) =>
  `url(data:font/ttf;base64,${fs.readFileSync(path.join(assetDir, name)).toString('base64')})`);
if (script.includes('</script') || style.includes('</style')) throw new Error('Built assets contain an unsafe HTML closing tag.');

const output = html
  .replace("default-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'",
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; media-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'")
  .replace(scriptMatch[0], '')
  .replace(styleMatch[0], () => `<style>${style}</style>`)
  .replace('</body>', () => `<script>${script}</script></body>`);
const target = path.join(__dirname, '..', 'presenter-application.html');
fs.writeFileSync(target, output);
console.log(`Created ${target}`);
