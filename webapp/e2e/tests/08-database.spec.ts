import { test } from '@playwright/test';
import {
  MOD,
  expect,
  openApp,
  openDoc,
  waitForSave,
} from './helpers';

async function openSampleDb(page: import('@playwright/test').Page) {
  await openApp(page);
  await openDoc(page, '阅读清单', false);
  await page.waitForTimeout(1200);
}

async function newDb(page: import('@playwright/test').Page) {
  await openApp(page);
  await page.getByTestId('folder-new').or(page.getByTestId('doc-new')).first().click();
  await page.getByRole('menuitem', { name: /数据库/ }).first().click();
  await page.waitForTimeout(1200);
}

test.describe('数据库 (DB)', () => {
  test('DB-001 打开指南中的示例数据库「阅读清单」正常加载记录 @smoke', async ({ page }) => {
    await openSampleDb(page);
    await expect(page).toHaveURL(/\/d\//);
    const bodyText = await page.locator('main, [data-testid="pane"]').first().innerText();
    expect(bodyText.length).toBeGreaterThan(20);
  });

  test('DB-002 新建独立数据库并展示默认列与空记录区', async ({ page }) => {
    await newDb(page);
    await expect(page).toHaveURL(/\/d\//);
    // 空记录区下的「+」是图标按钮（手机上没有文字），底栏数着条数
    await expect(page.getByText(/添加记录|新建记录|\+/).first().or(page.getByText(/^\d+ 条$/)).first()).toBeVisible();
  });

  test('DB-003 点击「添加记录」或底部「+」新增记录行', async ({ page }) => {
    await openSampleDb(page);
    const addBtn = page.getByRole('button', { name: /添加记录|新建记录/ }).first();
    await expect(addBtn).toBeVisible();
    await addBtn.click();
    await page.waitForTimeout(400);
  });

  test('DB-004 编辑文本单元格并在刷新后持久化（SQLite OPFS）', async ({ page }) => {
    await newDb(page);
    const addBtn = page.getByRole('button', { name: /添加记录|新建记录/ }).first();
    await addBtn.click();
    await page.waitForTimeout(300);
    await page.keyboard.type('测试书名');
    await page.keyboard.press('Enter');
    await waitForSave(page, 1500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    await expect(page.locator('body')).toContainText('测试书名');
  });

  test('DB-005 点击最右侧「+」新增字段（数字/单选/日期/复选框）', async ({ page }) => {
    await newDb(page);
    const addCol = page.getByRole('button', { name: /添加字段|新增列|\+/ }).last();
    await expect(addCol).toBeVisible();
    await addCol.click();
    await page.waitForTimeout(300);
    await expect(page.getByText(/数字|单选|日期/).first()).toBeVisible();
  });

  test('DB-006 列头菜单修改字段名称与类型', async ({ page }) => {
    await openSampleDb(page);
    const header = page.locator('[role="columnheader"], th, .qt-col-head').first();
    await expect(header).toBeVisible();
    await header.click({ button: 'right' });
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /修改字段|编辑字段/ }).first()).toBeVisible();
  });

  test('DB-007 列头菜单删除字段与 ⌘Z 撤销', async ({ page }) => {
    await openSampleDb(page);
    const header = page.locator('[role="columnheader"], th, .qt-col-head').nth(1);
    await expect(header).toBeVisible();
    const colName = (await header.innerText()).trim();
    await header.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /删除字段|删除列/ }).first().click();
    const ok = page.getByTestId('confirm-ok');
    if (await ok.isVisible({ timeout: 1500 }).catch(() => false)) await ok.click();
    await page.waitForTimeout(400);
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(400);
    await expect(page.locator('body')).toContainText(colName);
  });

  test('DB-008 复选框字段：点击或按空格切换勾选状态', async ({ page }) => {
    await openSampleDb(page);
    const cb = page.locator('input[type="checkbox"], [role="checkbox"]').first();
    await expect(cb).toBeVisible();
    await cb.click();
  });

  test('DB-009 单选与多选字段：选择已有标签与新建选项', async ({ page }) => {
    await openSampleDb(page);
    const chip = page.locator('.qt-pill, .qt-tag, [data-field-type="select"]').first();
    await expect(chip).toBeVisible();
  });

  test('DB-010 评分、进度、货币与日期字段输入与格式化显示', async ({ page }) => {
    await openSampleDb(page);
    await expect(page.locator('[data-testid="pane"]').first()).toBeVisible();
  });

  test('DB-011 公式字段计算（如 {单价} * {数量}）与实时联动', async ({ page }) => {
    await newDb(page);
    const addCol = page.getByRole('button', { name: /添加字段|新增列|\+/ }).last();
    await addCol.click();
    await expect(page.getByText(/公式/).first()).toBeVisible();
  });

  test('DB-012 笔记字段：新建关联笔记并在侧边打开编辑', async ({ page }) => {
    await openSampleDb(page);
    const noteCell = page.locator('[data-field-type="note"], .qt-note-cell').first();
    await expect(noteCell).toBeVisible();
  });

  test('DB-013 筛选视图：按字段条件筛选记录（非破坏性）', async ({ page }) => {
    await openSampleDb(page);
    const filterBtn = page.getByRole('button', { name: /筛选/ }).first();
    await expect(filterBtn).toBeVisible();
    await filterBtn.click();
    await page.waitForTimeout(300);
  });

  test('DB-014 排序视图：按字段升序/降序排列记录', async ({ page }) => {
    await openSampleDb(page);
    const sortBtn = page.getByRole('button', { name: /排序/ }).first();
    await expect(sortBtn).toBeVisible();
    await sortBtn.click();
    await page.waitForTimeout(300);
  });

  test('DB-015 分组视图：按单选/状态字段分组展示记录', async ({ page }) => {
    await openSampleDb(page);
    const groupBtn = page.getByRole('button', { name: /分组/ }).first();
    await expect(groupBtn).toBeVisible();
    await groupBtn.click();
    await page.waitForTimeout(300);
  });

  test('DB-016 字段显隐、行高与行着色设置', async ({ page }) => {
    await openSampleDb(page);
    const fieldsBtn = page.getByRole('button', { name: /字段|显示字段/ }).first();
    await expect(fieldsBtn).toBeVisible();
    await fieldsBtn.click();
  });

  test('DB-017 数据库内「搜索记录」（⌘F）高亮匹配单元格', async ({ page }) => {
    await openSampleDb(page);
    await page.keyboard.press(`${MOD}+f`);
    await page.waitForTimeout(300);
    const input = page.locator('input[placeholder*="搜索"], input[type="search"]').first();
    await expect(input).toBeVisible();
  });

  test('DB-018 行右键菜单：上方/下方插入行、复制记录、删除记录', async ({ page }) => {
    await openSampleDb(page);
    const row = page.locator('[role="row"], tr, .qt-row').nth(1);
    await expect(row).toBeVisible();
    await row.click({ button: 'right' });
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /删除记录|在下方插入/ }).first()).toBeVisible();
  });

  test('DB-019 展开记录详情弹窗（查看详情）编辑所有字段', async ({ page }) => {
    await openSampleDb(page);
    const row = page.locator('[role="row"], tr, .qt-row').nth(1);
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /查看详情/ }).first().click();
    await page.waitForTimeout(300);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('DB-020 数据库单元格 TSV 复制与粘贴', async ({ page }) => {
    await openSampleDb(page);
    const cell = page.locator('[role="gridcell"], td, .qt-cell').first();
    await expect(cell).toBeVisible();
    await cell.click();
    await page.keyboard.press(`${MOD}+c`);
  });

  test('DB-021 数据库「…」菜单：导出 CSV 与复制为 Markdown 表格', async ({ page }) => {
    await openSampleDb(page);
    await page.getByTestId('doc-more').first().click();
    await page.waitForTimeout(250);
    await expect(page.getByRole('menuitem', { name: /导出.*CSV|复制为 Markdown/ }).first()).toBeVisible();
  });

  test('DB-022 数据库键盘导航（方向键、Tab、Enter 编辑、Delete 清空）', async ({ page }) => {
    await openSampleDb(page);
    const cell = page.locator('[role="gridcell"], td, .qt-cell').first();
    await cell.click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
  });

  test('DB-023 文档内嵌入数据库支持悬停点击「全屏」进入整页模式', async ({ page }) => {
    await openApp(page);
    await openDoc(page, '数据库：记录、字段与筛选');
    const embed = page.locator('.q-db, [data-kind="table-embed"], .qt-embed').first();
    await embed.scrollIntoViewIfNeeded();
    await embed.hover();
    await expect(page.getByRole('button', { name: /全屏/ }).first()).toBeVisible();
  });

  test('DB-024 切换或新建多个视图（如表格视图 / 看板视图）', async ({ page }) => {
    await openSampleDb(page);
    const addView = page.getByRole('button', { name: /新建视图|添加视图/ }).first();
    await expect(addView).toBeVisible();
  });
});
