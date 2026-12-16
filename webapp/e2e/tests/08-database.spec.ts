// 数据库 (DB-001…DB-024), each against the desktop's behaviour (src/table/, crates/core/src/table/). The
// table package keeps the same cases for its playground (webapp/packages/table/tests/cases.mjs); here they
// run in the app, the sample 「阅读清单」 opened from the guides' 数据库 folder (20 records). Locators are the
// table's own testids: `th-<字段>` headers, `.qt-c[data-ri][data-fj]` cells, `table-grid`, `record-panel`…
import { test, type Locator, type Page } from '@playwright/test';
import { MOD, expect, isPhone, openApp, openDoc, treeRow } from './helpers';

async function openSampleDb(page: Page) {
  await openApp(page);
  await openDoc(page, '阅读清单', false);
  await page.getByTestId('table-grid').first().waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(300);
}
/** 新建 › 数据库 in the guides' 数据库 folder. */
async function newDb(page: Page) {
  await openApp(page);
  await openDoc(page, '数据库', false);
  await page.getByTestId('folder-new').first().click();
  await page.getByRole('menuitem', { name: /^数据库$/ }).first().click();
  await page.getByTestId('table-grid').first().waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(300);
}
const cell = (page: Page, row: number, col: number) => page.locator(`.qt-c[data-ri="${row}"][data-fj="${col}"]`).first();
const text = async (page: Page, row: number, col: number) => (await cell(page, row, col).innerText()).trim();
const count = async (page: Page) => Number((await page.locator('.qt-foot .qt-gut').first().innerText()).replace(/\D/g, ''));
const left = async (page: Page) => { await page.getByTestId('table-grid').first().evaluate((el) => { el.scrollLeft = 0; }); await page.waitForTimeout(100); };
/** The column a header named `name` is in (its data-fj), scrolled into sight. */
async function col(page: Page, name: string): Promise<number> {
  const th = page.getByTestId(`th-${name}`);
  await th.evaluate((e) => e.scrollIntoView({ inline: 'center', block: 'nearest' }));
  await page.waitForTimeout(100);
  const b = (await th.boundingBox())!;
  const cells = page.locator(".qt-c[data-ri='0']");
  for (let i = 0; i < (await cells.count()); i++) {
    const c = cells.nth(i), cb = await c.boundingBox();
    if (cb && Math.abs(cb.x - b.x) < 2) return Number(await c.getAttribute('data-fj'));
  }
  throw new Error(`no column ${name}`);
}
/** A Select's item: by keyboard (WebKit puts a long list's lower items under the scroll arrow). */
async function pick(page: Page, name: string) {
  const opt = page.getByRole('option', { name, exact: true });
  if ((await opt.getAttribute('data-slot')) === 'select-item') { await opt.focus(); await page.keyboard.press('Enter'); } else await opt.click();
}
async function fieldMenu(page: Page, name: string) {
  await page.getByTestId(`th-${name}`).click({ button: 'right' });
  await page.getByRole('menu').waitFor();
}
async function addField(page: Page, name: string, ty: string, more?: (form: Locator) => Promise<void>) {
  await page.getByTestId('add-field').first().click();
  await page.getByTestId('field-name').fill(name);
  await page.getByTestId('field-type').click();
  await pick(page, ty);
  if (more) await more(page.getByTestId('field-form'));
  await page.getByTestId('field-ok').click();
  await page.waitForTimeout(200);
}
async function panelOf(page: Page, k: string) {
  const pn = page.getByTestId(`panel-${k}`);
  if (!(await pn.isVisible())) await page.getByTestId(`tool-${k}`).click();
  await pn.waitFor();
  return pn;
}
/** Type into a cell (select, type, Enter), as the desktop's grid takes typing over a selected cell. */
async function typeIn(page: Page, row: number, colIx: number, v: string) {
  await cell(page, row, colIx).click();
  await page.keyboard.type(v);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
}

test.describe('数据库 (DB)', () => {
  test('DB-001 打开指南中的示例数据库「阅读清单」正常加载记录 @smoke', async ({ page }) => {
    await openSampleDb(page);
    await expect(page).toHaveURL(/\/d\//);
    expect(await count(page)).toBe(20);
    for (const f of ['书名', '作者', '状态', '类别', '评分']) await expect(page.getByTestId(`th-${f}`)).toHaveCount(1);
    expect(await text(page, 0, 0)).toBe('思考，快与慢');
  });

  test('DB-002 新建独立数据库并展示默认列与空记录区', async ({ page }) => {
    await newDb(page);
    await expect(page).toHaveURL(/\/d\//);
    // the desktop's blank table (table::blank_base): 「未命名数据库」, five text columns 文本 1…5, five empty records
    await expect(page.getByText('未命名数据库').first()).toBeVisible();
    for (let i = 1; i <= 5; i++) await expect(page.getByTestId(`th-文本 ${i}`)).toHaveCount(1);
    expect(await count(page)).toBe(5);
    await typeIn(page, 0, 0, '第一条');
    expect(await text(page, 0, 0)).toBe('第一条');
    await page.getByTestId('add-record').first().click();
    await page.waitForTimeout(150);
    expect(await count(page)).toBe(6);
  });

  test('DB-003 点击「添加记录」或底部「+」新增记录行', async ({ page }) => {
    await openSampleDb(page);
    await page.getByTestId('add-record').first().click();
    await page.waitForTimeout(150);
    await page.keyboard.type('工具栏加的');
    await page.keyboard.press('Enter');
    expect(await count(page)).toBe(21);
    await page.getByTestId('add-record-row').first().click();
    await page.waitForTimeout(150);
    await page.keyboard.type('底部加的');
    await page.keyboard.press('Enter');
    expect(await count(page)).toBe(22);
    const all = await page.locator('.qt-c[data-fj="0"]').allInnerTexts();
    expect(all.some((s) => s.includes('工具栏加的')) && all.some((s) => s.includes('底部加的'))).toBe(true);
  });

  test('DB-004 编辑文本单元格并在刷新后持久化（SQLite OPFS）', async ({ page, browserName }) => {
    // Playwright's WebKit has no OPFS (the app keeps its folders in memory there and says so), so nothing
    // outlives a reload; Safari itself has it
    test.skip(browserName === 'webkit', 'no OPFS in Playwright WebKit');
    await openSampleDb(page);
    await cell(page, 0, 0).dblclick();
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.type('测试书名');
    await page.keyboard.press('Enter');
    await expect(cell(page, 0, 0)).toHaveText('测试书名');
    await page.waitForTimeout(1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('table-grid').first().waitFor({ state: 'visible', timeout: 30_000 });
    await expect(cell(page, 0, 0)).toHaveText('测试书名');
  });

  test('DB-005 点击最右侧「+」新增字段（数字/单选/日期/复选框）', async ({ page }) => {
    await openSampleDb(page);
    for (const [n, ty] of [['数字列', '数字'], ['单选列', '单选'], ['日期列', '日期'], ['勾选列', '复选框']]) {
      await addField(page, n, ty);
      await expect(page.getByTestId(`th-${n}`)).toBeVisible();
    }
    const j = await col(page, '勾选列');
    await expect(cell(page, 0, j).locator('[role=checkbox]')).toHaveCount(1);
  });

  test('DB-006 列头菜单修改字段名称与类型', async ({ page }) => {
    await openSampleDb(page);
    await fieldMenu(page, '进度');
    await page.getByRole('menuitem', { name: '修改字段/列' }).click();
    await page.getByTestId('field-name').fill('完成度');
    await page.getByTestId('field-type').click();
    await pick(page, '数字');
    await page.getByTestId('field-ok').click();
    await expect(page.getByTestId('th-完成度')).toBeVisible();
    await expect(page.getByTestId('th-进度')).toHaveCount(0);
    expect(await text(page, 0, await col(page, '完成度'))).toMatch(/^\d/);
  });

  test('DB-007 列头菜单删除字段与 ⌘Z 撤销', async ({ page }) => {
    await openSampleDb(page);
    await addField(page, '临时列', '文本');
    await typeIn(page, 0, await col(page, '临时列'), '留着的值');
    await fieldMenu(page, '临时列');
    await page.getByRole('menuitem', { name: '删除字段/列' }).click();
    // the desktop always asks first (src/table/menus.rs `confirm_delete_fields`)
    const ask = page.getByTestId('delete-ask');
    await expect(ask).toContainText('将删除该字段在 20 条记录中的数据');
    await ask.getByRole('button', { name: '删除', exact: true }).click();
    await expect(page.getByTestId('th-临时列')).toHaveCount(0);
    await left(page);
    await cell(page, 0, 0).click();
    await page.keyboard.press(`${MOD}+z`);
    await expect(page.getByTestId('th-临时列')).toHaveCount(1);
    expect(await text(page, 0, await col(page, '临时列'))).toBe('留着的值');
  });

  test('DB-008 复选框字段：点击或按空格切换勾选状态', async ({ page }) => {
    await openSampleDb(page);
    await addField(page, '已买', '复选框');
    const j = await col(page, '已买');
    const box = cell(page, 1, j).locator('[role=checkbox]');
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'true');
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'false');
    await cell(page, 2, j).click({ position: { x: 4, y: 4 } });
    await page.keyboard.press(' ');
    await expect(cell(page, 2, j).locator('[role=checkbox]')).toHaveAttribute('aria-checked', 'true');
  });

  test('DB-009 单选与多选字段：选择已有标签与新建选项', async ({ page }) => {
    await openSampleDb(page);
    const j = await col(page, '类别');
    await cell(page, 2, j).dblclick();
    const pop = page.locator('[cmdk-root]');
    await pop.waitFor();
    await pop.locator('input').fill('心理学');
    await page.getByRole('option', { name: '心理学', exact: true }).click();
    await pop.locator('input').fill('网页新类别');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(cell(page, 2, j)).toContainText('心理学');
    await expect(cell(page, 2, j)).toContainText('网页新类别');
    expect(await cell(page, 2, j).locator('[data-slot=badge]').count()).toBeGreaterThanOrEqual(2);
  });

  test('DB-010 评分、进度、货币与日期字段输入与格式化显示', async ({ page }) => {
    await openSampleDb(page);
    expect(await cell(page, 0, await col(page, '评分')).locator('svg').count()).toBeGreaterThanOrEqual(5);
    await expect(cell(page, 0, await col(page, '进度')).locator('.qt-progress')).toHaveCount(1);
    await addField(page, '价格', '货币');
    let j = await col(page, '价格');
    await typeIn(page, 0, j, '12.5');
    expect(await text(page, 0, j)).toMatch(/¥\s?12\.50/);
    await addField(page, '读完那天', '日期');
    // a date is picked from a calendar under the cell, as on the desktop
    j = await col(page, '读完那天');
    await cell(page, 0, j).dblclick();
    await page.getByRole('button', { name: '今天' }).click();
    const d = new Date(), pad = (n: number) => String(n).padStart(2, '0');
    await expect(cell(page, 0, j)).toHaveText(`${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`);
  });

  test('DB-011 公式字段计算（如 {单价} * {数量}）与实时联动', async ({ page }) => {
    await openSampleDb(page);
    await addField(page, '单价', '数字');
    await addField(page, '数量', '数字');
    await typeIn(page, 0, await col(page, '单价'), '3');
    await typeIn(page, 0, await col(page, '数量'), '4');
    await addField(page, '总价', '公式', async (form) => { await form.getByTestId('formula').fill('{单价} * {数量}'); await page.waitForTimeout(200); });
    expect(await text(page, 0, await col(page, '总价'))).toBe('12');
    await typeIn(page, 0, await col(page, '单价'), '5');
    await expect(cell(page, 0, await col(page, '总价'))).toHaveText('20');
  });

  test('DB-012 笔记字段：新建关联笔记并在侧边打开编辑', async ({ page }) => {
    await openSampleDb(page);
    await addField(page, '读书笔记', '笔记');
    const j = await col(page, '读书笔记');
    // an empty cell opens the picker, 新建笔记 first; Esc makes nothing (no notes folder appears)
    await cell(page, 0, j).dblclick();
    const picker = page.getByTestId('note-picker');
    await expect(picker.getByTestId('note-new')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    expect(await text(page, 0, j)).toBe('');
    // 新建笔记: a note titled as the record, in 「阅读清单 · 笔记」 beside the table, open in 记录详情
    await cell(page, 0, j).dblclick();
    await page.getByTestId('note-new').click();
    const pane = page.getByTestId('note-pane');
    await expect(pane).toBeVisible();
    await expect(page.getByTestId('note-title')).toHaveText('思考，快与慢');
    await expect(cell(page, 0, j)).toContainText('思考，快与慢');
    await expect(cell(page, 0, j)).toContainText('空笔记');
    // written in the pane, saved a moment later: the cell no longer says 空笔记
    await pane.locator('.q-root .q-blocks .q-block').first().click();
    await page.keyboard.type('系统 1 与系统 2');
    await page.waitForTimeout(1500);
    await expect(cell(page, 0, j)).not.toContainText('空笔记');
    await pane.getByRole('button', { name: '关闭' }).click();
    await expect(pane).toHaveCount(0);
    if (!isPhone(page)) await expect(await treeRow(page, '阅读清单 · 笔记')).toBeVisible();
    // opened again from the cell: the note, with what was written
    await cell(page, 0, j).dblclick();
    await expect(page.getByTestId('note-pane')).toContainText('系统 1 与系统 2');
    await page.getByTestId('note-pane').getByRole('button', { name: '关闭' }).click();
    // deleting the record asks about its note (src/table/notes.rs): 一起删除 sends it to the 回收站, ⌘Z brings both back
    await left(page);
    await cell(page, 0, 0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '删除记录' }).click();
    const ask = page.getByTestId('delete-ask');
    await expect(ask).toContainText('同时把笔记「思考，快与慢」移进回收站？');
    await ask.getByRole('button', { name: '一起删除' }).click();
    await expect(ask).toHaveCount(0);
    await expect.poll(() => count(page)).toBe(19);
    await cell(page, 0, 0).click();
    await page.keyboard.press(`${MOD}+z`);
    await expect.poll(() => count(page)).toBe(20);
    await expect(cell(page, 0, await col(page, '读书笔记'))).toContainText('思考，快与慢');
  });

  test('DB-013 筛选视图：按字段条件筛选记录（非破坏性）', async ({ page }) => {
    await openSampleDb(page);
    const panel = await panelOf(page, 'filter');
    await page.getByTestId('add-cond').click();
    await panel.locator('button[role=combobox]').first().click();
    await pick(page, '书名');
    await panel.locator('input').last().fill('之');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const n = await count(page);
    expect(n > 0 && n < 20).toBe(true);
    for (const s of await page.locator('.qt-c[data-fj="0"]').allInnerTexts()) expect(s).toContain('之');
    await (await panelOf(page, 'filter')).getByRole('button', { name: '删除' }).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    expect(await count(page)).toBe(20);
  });

  test('DB-014 排序视图：按字段升序/降序排列记录', async ({ page }) => {
    await openSampleDb(page);
    await fieldMenu(page, '书名');
    await page.getByRole('menuitem', { name: '按 A 到 Z 排序' }).click();
    await page.waitForTimeout(200);
    const up = await page.locator('.qt-c[data-fj="0"]').allInnerTexts();
    await fieldMenu(page, '书名');
    await page.getByRole('menuitem', { name: '按 Z 到 A 排序' }).click();
    await page.waitForTimeout(200);
    const down = await page.locator('.qt-c[data-fj="0"]').allInnerTexts();
    expect(down).toEqual([...up].reverse());
  });

  test('DB-015 分组视图：按单选/状态字段分组展示记录', async ({ page }) => {
    await openSampleDb(page);
    await fieldMenu(page, '状态');
    await page.getByRole('menuitem', { name: '按此字段分组' }).click();
    const groups = page.getByTestId('group-head');
    await expect(groups.first()).toBeVisible();
    expect(await groups.count()).toBeGreaterThanOrEqual(4);
    const before = await page.locator('.qt-c[data-ri]').count();
    await groups.first().locator('button, [role=button], svg').first().click();
    await page.waitForTimeout(200);
    expect(await page.locator('.qt-c[data-ri]').count()).toBeLessThan(before);
  });

  test('DB-016 字段显隐、行高与行着色设置', async ({ page }) => {
    await openSampleDb(page);
    await fieldMenu(page, '作者');
    await page.getByRole('menuitem', { name: '隐藏字段/列' }).click();
    await expect(page.getByTestId('th-作者')).toHaveCount(0);
    const h0 = (await cell(page, 0, 0).boundingBox())!.height;
    await (await panelOf(page, 'height')).getByText('高', { exact: true }).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    expect((await cell(page, 0, 0).boundingBox())!.height).toBeGreaterThan(h0);
    await (await panelOf(page, 'fields')).getByRole('switch').nth(1).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('th-作者')).toHaveCount(1);
  });

  test('DB-017 数据库内「搜索记录」（⌘F）高亮匹配单元格', async ({ page }) => {
    await openSampleDb(page);
    await cell(page, 0, 0).click();
    await page.keyboard.press(`${MOD}+f`);
    await page.getByTestId('find-bar').locator('input').waitFor();
    await page.keyboard.type('沙丘');
    await expect(page.locator('.qt-c[data-found]')).toHaveCount(1);
    await expect(page.locator('.qt-c[data-found]')).toContainText('沙丘');
  });

  test('DB-018 行右键菜单：上方/下方插入行、复制记录、删除记录', async ({ page }) => {
    await openSampleDb(page);
    const name1 = await text(page, 1, 0);
    await cell(page, 1, 0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '向下插入 1 行' }).click();
    await page.waitForTimeout(150);
    expect(await count(page)).toBe(21);
    expect(await text(page, 2, 0)).toBe('');
    await page.keyboard.press('Escape');
    await cell(page, 0, 0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '删除记录' }).click();
    await page.waitForTimeout(150);
    expect(await count(page)).toBe(20);
    expect(await text(page, 0, 0)).toBe(name1);
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(150);
    expect(await count(page)).toBe(21);
    expect(await text(page, 0, 0)).toBe('思考，快与慢');
  });

  test('DB-019 展开记录详情弹窗（查看详情）编辑所有字段', async ({ page }) => {
    await openSampleDb(page);
    await cell(page, 3, 0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '查看详情' }).click();
    // 记录详情 is a panel beside the grid (a sheet on a phone), as the desktop's
    const panel = page.getByTestId('record-panel');
    await panel.waitFor();
    expect(await panel.evaluate((e) => getComputedStyle(e).position)).toBe(isPhone(page) ? 'fixed' : 'static');
    for (const f of ['作者', '状态', '评分', '进度']) expect(await panel.getByText(f, { exact: true }).count()).toBeGreaterThan(0);
    const title = page.getByTestId('record-title');
    await title.fill('详情里改的');
    await title.press('Enter');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    expect(await text(page, 3, 0)).toBe('详情里改的');
  });

  test('DB-020 数据库单元格 TSV 复制与粘贴', async ({ page }) => {
    await openSampleDb(page);
    await cell(page, 0, 0).click();
    await cell(page, 1, 1).click({ modifiers: ['Shift'] });
    const tsv = await page.evaluate(() => new Promise<string>((ok) => {
      const el = document.querySelector('[data-testid=grid-keys]')!;
      el.addEventListener('copy', (e) => setTimeout(() => ok((e as ClipboardEvent).clipboardData!.getData('text/plain'))), { once: true });
      el.dispatchEvent(new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }));
    }));
    expect(tsv.split('\n').filter(Boolean).length).toBe(2);
    expect(tsv.split('\n')[0]!.split('\t').length).toBe(2);
    await cell(page, 4, 0).click();
    await page.evaluate((t) => {
      const d = new DataTransfer(); d.setData('text/plain', t);
      document.querySelector('[data-testid=grid-keys]')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
    }, tsv);
    await page.waitForTimeout(150);
    expect(await text(page, 4, 0)).toBe(await text(page, 0, 0));
    expect(await text(page, 5, 1)).toBe(await text(page, 1, 1));
  });

  test('DB-021 数据库「…」菜单：导出 CSV 与复制为 Markdown 表格', async ({ page }) => {
    await openSampleDb(page);
    await page.getByTestId('table-more').first().click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: '导出为 CSV' }).click()]);
    expect(dl.suggestedFilename()).toBe('阅读清单.csv');
    await page.getByRole('menu').waitFor({ state: 'detached' }).catch(() => {});
    await page.evaluate(() => { (window as never as { __copied: string | null }).__copied = null; navigator.clipboard.writeText = async (s: string) => { (window as never as { __copied: string }).__copied = s; }; });
    await page.getByTestId('table-more').first().click();
    await page.getByRole('menuitem', { name: '复制为 Markdown 表格' }).click();
    await page.waitForTimeout(200);
    const md = await page.evaluate(() => (window as never as { __copied: string }).__copied);
    expect(md.startsWith('| 书名 |')).toBe(true);
    expect(md.split('\n').length).toBe(22);
  });

  test('DB-022 数据库键盘导航（方向键、Tab、Enter 编辑、Delete 清空）', async ({ page }) => {
    await openSampleDb(page);
    await cell(page, 0, 0).click();
    const head = page.locator('.qt-c[data-head]');
    const at = async () => [Number(await head.getAttribute('data-ri')), Number(await head.getAttribute('data-fj'))];
    await page.keyboard.press('ArrowDown'); expect(await at()).toEqual([1, 0]);
    await page.keyboard.press('ArrowRight'); expect(await at()).toEqual([1, 1]);
    await page.keyboard.press('Tab'); expect(await at()).toEqual([1, 2]);
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('ArrowUp'); expect(await at()).toEqual([0, 1]);
    await page.keyboard.press('Enter'); expect(await at()).toEqual([1, 1]);
    await page.keyboard.press('F2');
    await page.keyboard.press('End');
    await page.keyboard.type('·加');
    await page.keyboard.press('Enter');
    expect(await text(page, 1, 1)).toMatch(/·加$/);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Delete');
    await expect(cell(page, 1, 1)).toHaveText('');
  });

  test('DB-023 文档内嵌入数据库支持悬停点击「全屏」进入整页模式', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '数据库：记录、字段与筛选');
    const head = page.getByTestId('table-inline-head').first();
    await head.scrollIntoViewIfNeeded();
    await head.hover();
    await page.getByTestId('table-expand').first().click();
    const full = page.getByTestId('table-full');
    await expect(full.getByTestId('table-grid')).toBeVisible();
    const b = (await full.getByTestId('table-grid').boundingBox())!;
    const vp = page.viewportSize()!;
    expect(b.width).toBeGreaterThan(vp.width * 0.8);
    await full.getByRole('button', { name: '退出全屏' }).click();
    await expect(full).toHaveCount(0);
  });

  // The desktop has no views to switch or make (src/table/menus.rs `bar`: 「A file is one table with one
  // view: the pane's chrome is one line」; ViewKind's 看板 / 日历 / 甘特 / 表单 are the model's alone, made
  // with the CLI's `quiet table view add`). The web the same: one line, the grid, no view tabs or picker.
  test('DB-024 一个文件一张表一个视图：工具栏一行，没有视图切换（同桌面）', async ({ page }) => {
    await openSampleDb(page);
    const bar = page.getByTestId('table-bar').first();
    await expect(bar).toBeVisible();
    await expect(bar.getByTestId('add-record')).toBeVisible();
    await expect(bar.getByRole('button', { name: '搜索' })).toBeVisible();
    for (const name of [/视图/, /看板/, /日历/, /甘特/, /表单/]) await expect(page.getByRole('tab', { name })).toHaveCount(0);
    await expect(bar.getByRole('button', { name: /视图|看板|日历|甘特|表单/ })).toHaveCount(0);
    await expect(page.getByTestId('table-grid')).toHaveCount(1);
    // the 「…」 menu has no view to add either
    await bar.getByRole('button', { name: /更多/ }).first().click();
    await expect(page.getByRole('menuitem', { name: /视图/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  });
});
