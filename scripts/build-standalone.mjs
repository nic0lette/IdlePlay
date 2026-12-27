import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const OUT_FILE = process.argv[2] || path.join(ROOT, 'dist', 'drift_standalone.html');

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
const svg = fs.readFileSync(path.join(ROOT, 'favicon.svg'), 'utf8');
const simJs = stripModuleSyntax(fs.readFileSync(path.join(ROOT, 'src', 'sim.js'), 'utf8'));
const audioJs = stripModuleSyntax(fs.readFileSync(path.join(ROOT, 'src', 'audio.js'), 'utf8'));
const rendererJs = stripModuleSyntax(fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8'));
const mainJs = stripModuleSyntax(fs.readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8'));

const faviconDataUri = 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');

const bundledScript = `(() => {\n'use strict';\n\n/* --- sim.js --- */\n${simJs}\n\n/* --- audio.js --- */\n${audioJs}\n\n/* --- renderer.js --- */\n${rendererJs}\n\n/* --- main.js --- */\n${mainJs}\n})();`;

// Remove Lab link inside standalone artifact so it has no broken relative link
let out = html
  .replace(/<link rel="icon" href="\.\/favicon\.svg" type="image\/svg\+xml"\s*\/?>/, `<link rel="icon" href="${faviconDataUri}" type="image/svg+xml" />`)
  .replace(/<link rel="stylesheet" href="\.\/styles\.css"\s*\/?>/, `<style>\n${css}\n</style>`)
  .replace(/<a class="footer-link" href="\.\/prototypes\/">Lab<\/a>/, '')
  .replace(/<script type="module" src="\.\/src\/main\.js"><\/script>/, () => `<script>\n${bundledScript}\n</script>`);

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, out, 'utf8');
console.log(`Built standalone HTML (${(Buffer.byteLength(out, 'utf8') / 1024).toFixed(1)} KB): ${OUT_FILE}`);
