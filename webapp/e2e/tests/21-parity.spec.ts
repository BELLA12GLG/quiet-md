// The GPUI build's behaviour where the web had drifted from it (web-stack-shots/navuser-1216/parity.md):
// each case names its item there, and asserts what src/ does.
import { test, type Page } from '@playwright/test';
import { closeDrawer, ensureSidebar, expect, focusBody, isPhone, newBlankDoc, openApp, openDocMore, openRootPage, openRowMenu, openSettings, openSubmenu, leaveSettings, treeRow, waitForSave } from './helpers';

/** The first top-level folder's page. */
const rootPage = (page: Page) => openRootPage(page);

/** 新建 › `kind` from the folder page in front. */
async function fromNew(page: Page, kind: string | RegExp) {
  if (isPhone(page)) await closeDrawer(page);
  await page.getByTestId('folder-new').or(page.getByTestId('phone-new')).first().click();
  await page.waitForTimeout(250);
  await page.getByRole('menuitem', { name: kind, exact: typeof kind === 'string' }).first().click();
  await page.waitForTimeout(600);
}

/** The selected row in the tree: the page in front. */
const selectedRow = (page: Page) => page.locator('[data-testid=tree-row][data-selected=true]').first();

test.describe('GPUI 行为对照 (PR)', () => {
  test('PR-003 点文件夹名：打开它的页面，每点一次展开或收起；关掉「点击文件夹名时展开」后只打开', async ({ page }) => {
    await openApp(page);
    await ensureSidebar(page);
    const row = page.locator('[data-testid=tree-row][data-title="画板"]').first();
    await expect(row).toHaveAttribute('data-row-open', '0');
    await row.click();
    await page.waitForURL((u) => u.pathname.startsWith('/f/'), { timeout: 15_000 });
    const at = page.url();
    await ensureSidebar(page);
    await expect(row, 'the first click opens its page and unfolds it').toHaveAttribute('data-row-open', '1');
    await row.click();
    await expect(row, 'a second click folds it (folder_click: every click flips the fold)').toHaveAttribute('data-row-open', '0');
    expect(page.url(), 'and stays on its page').toBe(at);
    // the heading folds as its page opens too
    const head = page.getByTestId('root-heading').first();
    await head.click();
    await page.waitForURL((u) => u.href !== at, { timeout: 15_000 });
    await ensureSidebar(page);
    await expect(head).toHaveAttribute('data-row-open', '0');
    await head.getByTestId('root-fold').click();
    // 设置 › 通用 › 点击文件夹名时展开 off: the name only opens the page
    await openSettings(page);
    if (isPhone(page)) await closeDrawer(page);
    await page.getByTestId('pref-folder-name-unfolds').click();
    await leaveSettings(page);
    await ensureSidebar(page);
    await row.click();
    await page.waitForURL((u) => u.href === at, { timeout: 15_000 });
    await ensureSidebar(page);
    await expect(row, 'off: the name leaves the fold alone').toHaveAttribute('data-row-open', '0');
    await row.getByTestId('row-fold').click();
    await expect(row, 'its arrow still unfolds it').toHaveAttribute('data-row-open', '1');
  });

  test('PR-036 「新建子文档」只给 Quiet 文档，不给 Markdown（行菜单和文档「…」）', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对照 Quiet 文档');
    await waitForSave(page);
    await openDocMore(page);
    await expect(page.getByRole('menuitem', { name: '新建子文档' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await rootPage(page);
    await fromNew(page, 'Markdown');
    await page.waitForURL((u) => u.pathname.startsWith('/d/'), { timeout: 15_000 });
    await page.waitForTimeout(800);
    await openDocMore(page);
    await expect(page.getByRole('menuitem', { name: '复制' }).first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '新建子文档' }), 'a Markdown page takes no child page (tree.rs takes_children)').toHaveCount(0);
    await page.keyboard.press('Escape');
    await ensureSidebar(page);
    await openRowMenu(page, selectedRow(page));
    await expect(page.getByRole('menuitem', { name: '创建副本' }).first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name: '新建子文档' })).toHaveCount(0);
  });

  test('PR-035 行菜单「下载」是子菜单，Markdown 打开导出对话框', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对照下载');
    await waitForSave(page);
    const row = await treeRow(page, '对照下载');
    await openRowMenu(page, row);
    await openSubmenu(page, '下载');
    await page.getByRole('menuitem', { name: 'Markdown', exact: true }).click();
    await expect(page.getByTestId('export-md'), 'sidebar.rs rm-md → open_export_md').toBeVisible();
  });

  test('PR-037 文件夹「存为模板」存的是整个文件夹，从模板新建一次建出来（PR-038 列出文件夹模板）', async ({ page }) => {
    await openApp(page);
    await rootPage(page);
    await fromNew(page, '文件夹');
    const field = page.getByTestId('rename-field');
    // the new folder's name field (make → rename); where it has already gone, 重命名 from its row
    if (!(await field.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false))) {
      await openRowMenu(page, await treeRow(page, '新建文件夹'));
      await page.getByRole('menuitem', { name: '重命名' }).click();
    }
    await expect(field).toBeVisible();
    await field.fill('模板源组');
    await field.press('Enter');
    await page.waitForTimeout(600);
    const folder = await treeRow(page, '模板源组');
    await folder.click();
    await page.getByTestId('folder-page').waitFor();
    await page.waitForTimeout(300);
    await fromNew(page, '文档');
    await page.keyboard.type('组内一页');
    await page.keyboard.press('Enter');
    await waitForSave(page);
    await openRowMenu(page, await treeRow(page, '模板源组'));
    await page.getByRole('menuitem', { name: '存为模板' }).click();
    await expect(page.getByText(/已存为模板/).first()).toBeVisible();
    await rootPage(page);
    if (isPhone(page)) await closeDrawer(page);
    await page.getByTestId('folder-new').or(page.getByTestId('phone-new')).first().click();
    await openSubmenu(page, '从模板新建');
    const made = page.getByRole('menuitem', { name: '模板源组' });
    await expect(made, 'templates.rs lists a folder template').toHaveCount(1);
    await made.click();
    // the copy is a folder, its page in it: opened as a folder page with the page as a card
    await page.waitForURL((u) => u.pathname.startsWith('/f/'), { timeout: 15_000 });
    await expect(page.getByTestId('folder-page')).toBeVisible();
    await expect(page.locator('[data-page-item]').filter({ hasText: '组内一页' })).toHaveCount(1);
  });

  test('PR-051 非破坏性确认框回车执行，破坏性的回车取消', async ({ page }) => {
    await openApp(page);
    await newBlankDoc(page, '对照回车');
    await waitForSave(page);
    // destructive (删除): 取消 has the focus, so ↩ keeps the page
    await openRowMenu(page, await treeRow(page, '对照回车'));
    await page.getByRole('menuitem', { name: '删除' }).click();
    const dialog = page.getByTestId('confirm');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('confirm-cancel')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('tree-row').filter({ hasText: '对照回车' })).toHaveCount(1);
    // not destructive (版本历史 › 恢复到此版本): the action has it, and ↩ restores
    if (isPhone(page)) await closeDrawer(page);
    await focusBody(page);
    await page.keyboard.type('第一版');
    await waitForSave(page);
    await openDocMore(page);
    await page.getByRole('menuitem', { name: /版本历史/ }).first().click();
    await page.waitForTimeout(500);
    // 保存当前版本: the page as it is now beside the one made when it was created
    const save = page.getByRole('button', { name: /保存.*版本/ }).first();
    if (await save.isVisible().catch(() => false)) { await save.click(); await page.waitForTimeout(500); }
    const rows = page.getByTestId('history-row');
    test.skip((await rows.count()) < 2, 'one version only on this backend');
    await rows.last().click();
    await page.getByTestId('history-restore').click();
    await expect(page.getByTestId('confirm-ok')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
  });
});
