// Netlify build: copy only the public site into _site/ (keeps node_modules, tools and raw data out of the deploy).
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
const OUT = '_site';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT);
for (const f of ['index.html', 'play.html', 'blog.html', 'profile.html', 'style.css', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'js', 'assets', 'data/southie.json', 'data/southie-slice.json', 'data/preview.html']) {
  if (existsSync(f)) cpSync(f, `${OUT}/${f}`, { recursive: true });
}
console.log('site built into', OUT);
