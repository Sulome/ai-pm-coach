#!/usr/bin/env node
/* 把 data/*.json 打包成 js/data.js（因为 file:// 直开时 fetch 会被浏览器拦）。
   用法：node tools/build_data.js
   改完 data/*.json 后必须重跑一次，否则页面读到的还是旧的 data.js。 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const out = {
  jobs: read('data/jobs.json'),
  cost: read('data/cost.json'),
  failures: read('data/failures.json')
};
const body = '/* 由 tools/build_data.js 从 data/*.json 生成，不要手改。 */\n' +
  'window.DATA = ' + JSON.stringify(out, null, 1) + ';\n';
fs.writeFileSync(path.join(root, 'js/data.js'), body, 'utf8');
console.log('js/data.js 已生成：' +
  Object.keys(out).map(k => k + '=' + (Array.isArray(out[k].jobs || out[k].items) ? (out[k].jobs || out[k].items).length : 'obj')).join(' '));
