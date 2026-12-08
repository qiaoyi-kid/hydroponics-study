import {cpSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

const root = import.meta.dirname;
const output = resolve(root, 'pages-dist');
const apiBase = process.env.STUDY_API_URL || 'https://hydroponics-listening-study-1208.kkkkid.chatgpt.site';
const parsed = new URL(apiBase);
if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
  throw new Error('The study API must use HTTPS.');
}
mkdirSync(output, {recursive: true});
for (const file of ['index.html','app.js','client-api.js','style.css','hero.webp','test.wav']) {
  cpSync(resolve(root, 'public', file), resolve(output, file));
}
writeFileSync(resolve(output, 'config.js'), 'globalThis.STUDY_CONFIG = ' + JSON.stringify({apiBase: parsed.origin}) + ';\n');
writeFileSync(resolve(output, '.nojekyll'), '');
writeFileSync(resolve(output, 'admin.html'),
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>研究者结果页</title><meta http-equiv="refresh" content="0; url='
  + parsed.origin + '/admin"><p><a href="' + parsed.origin + '/admin">打开研究者结果页</a></p></html>');
console.log('GitHub Pages files generated in pages-dist/');
