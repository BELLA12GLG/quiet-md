// Summarize Playwright JSON results (results.json) by area into RESULTS.md.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const resultsPath = resolve(root, 'results.json');
const casesPath = resolve(root, 'cases.json');
const outPath = resolve(root, 'RESULTS.md');

if (!existsSync(resultsPath)) {
  console.error('results.json not found. Run playwright test first.');
  process.exit(1);
}

const raw = JSON.parse(readFileSync(resultsPath, 'utf8'));
const cases = existsSync(casesPath) ? JSON.parse(readFileSync(casesPath, 'utf8')) : [];
const caseMap = new Map(cases.map((c) => [c.id, c]));

const AREA_BY_PREFIX = {
  SB: '侧栏',
  FL: '文件夹页',
  BK: '编辑器各类 block',
  SC: '选区与剪贴板与拖放',
  MD: 'Markdown 快捷输入',
  SL: '斜杠菜单',
  TB: '表格（文档内表格）',
  DB: '数据库',
  BD: '画板',
  CM: '评论',
  SR: '搜索',
  TS: '标签页和分屏',
  VH: '版本历史',
  TR: '回收站',
  ST: '设置',
  SY: '同步和 E2EE',
  AU: '登录',
  IE: '导入导出',
  OF: '离线',
};

const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;]*m/g, '');
const firstLine = (s) => stripAnsi(s).split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';

const records = [];
function walk(suite, file) {
  const f = suite.file || file;
  for (const spec of suite.specs || []) {
    const title = spec.title || '';
    const m = title.match(/^([A-Z]{2}-\d{3})\b/);
    const id = m ? m[1] : '';
    const prefix = id ? id.split('-')[0] : '';
    const c = caseMap.get(id);
    const area = c?.area || AREA_BY_PREFIX[prefix] || '其他';
    for (const t of spec.tests || []) {
      const project = t.projectName || 'default';
      const last = (t.results || [])[t.results.length - 1] || {};
      const status = t.status === 'skipped' ? 'skipped'
        : t.status === 'expected' ? 'passed'
        : t.status === 'flaky' ? 'flaky'
        : 'failed';
      const annotations = (t.annotations || []).map((a) => `${a.type}${a.description ? `: ${a.description}` : ''}`).join('; ');
      const errMsg = last.error?.message || last.errors?.[0]?.message || '';
      const shot = (last.attachments || []).find((a) => a.name === 'screenshot' && a.path)?.path || '';
      records.push({
        id,
        title,
        area,
        file: f,
        project,
        status,
        error: firstLine(errMsg),
        screenshot: shot ? relative(root, shot) : '',
        annotations,
        expected: c?.expected || '',
        source: c?.source || '',
      });
    }
  }
  for (const child of suite.suites || []) walk(child, f);
}
for (const s of raw.suites || []) walk(s, s.file);

const totals = { total: records.length, passed: 0, failed: 0, skipped: 0, flaky: 0 };
const byProject = new Map();
const byArea = new Map();
for (const r of records) {
  totals[r.status] = (totals[r.status] || 0) + 1;
  if (!byProject.has(r.project)) byProject.set(r.project, { total: 0, passed: 0, failed: 0, skipped: 0 });
  const p = byProject.get(r.project);
  p.total++; p[r.status] = (p[r.status] || 0) + 1;
  if (!byArea.has(r.area)) byArea.set(r.area, { total: 0, passed: 0, failed: 0, skipped: 0 });
  const a = byArea.get(r.area);
  a.total++; a[r.status] = (a[r.status] || 0) + 1;
}

const lines = [];
lines.push('# Quiet Web E2E 测试结果汇总');
lines.push('');
lines.push(`- 运行时间：${new Date().toISOString()}`);
lines.push(`- 目标地址：${process.env.QUIET_WEB_URL || 'https://quiet-web-next-staging.sidashu233.workers.dev'}`);
lines.push(`- 用例定义总数：${cases.length} 条`);
lines.push(`- 本次执行总实例数：${totals.total}（通过 ${totals.passed}，失败 ${totals.failed}，跳过/fixme ${totals.skipped}）`);
lines.push('');

lines.push('## 按 Project 汇总');
lines.push('');
lines.push('| Project | 总数 | 通过 | 失败 | 跳过/fixme |');
lines.push('|---|---:|---:|---:|---:|');
for (const [proj, s] of byProject) {
  lines.push(`| ${proj} | ${s.total} | ${s.passed} | ${s.failed} | ${s.skipped} |`);
}
lines.push('');

lines.push('## 按区域汇总（所有 Project 合计）');
lines.push('');
lines.push('| 区域 | 总数 | 通过 | 失败 | 跳过/fixme |');
lines.push('|---|---:|---:|---:|---:|');
for (const [area, s] of byArea) {
  lines.push(`| ${area} | ${s.total} | ${s.passed} | ${s.failed} | ${s.skipped} |`);
}
lines.push('');

const failed = records.filter((r) => r.status === 'failed');
lines.push(`## 失败用例明细（共 ${failed.length} 条执行失败）`);
lines.push('');
if (!failed.length) {
  lines.push('无失败用例。');
} else {
  // Group identical case IDs across projects to keep table readable, while listing every failure
  lines.push('| 用例 ID | Project | 区域 | 桌面预期（依据） | 实际错误首行 | 截图 |');
  lines.push('|---|---|---|---|---|---|');
  const esc = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  for (const r of failed) {
    const exp = r.expected ? `${r.expected}（\`${r.source}\`）` : '';
    const shotCell = r.screenshot ? `\`${r.screenshot}\`` : '-';
    lines.push(`| ${esc(r.id || r.title)} | ${esc(r.project)} | ${esc(r.area)} | ${esc(exp)} | ${esc(r.error)} | ${shotCell} |`);
  }
}
lines.push('');

writeFileSync(outPath, lines.join('\n'));
console.log(`Wrote ${outPath} (${totals.passed} passed, ${totals.failed} failed, ${totals.skipped} skipped)`);
