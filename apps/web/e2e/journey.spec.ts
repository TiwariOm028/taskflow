import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'Sup3r-secret-pass';
const stamp = Date.now().toString(36);
const owner = { name: 'Olivia Owner', email: `olivia-${stamp}@example.com` };
const mate = { name: 'Tom Teammate', email: `tom-${stamp}@example.com` };

async function latestLink(page: Page, to: string, path: string) {
  const res = await page.request.get('/api/v1/dev/mail');
  const mail = (await res.json()).data.find(
    (m: { to: string; text: string }) => m.to === to && m.text.includes(path),
  );
  const match = mail.text.match(/https?:\/\/\S+/);
  return new URL(match[0]).pathname + new URL(match[0]).search;
}

async function register(page: Page, u: { name: string; email: string }) {
  await page.goto('/register');
  await page.getByLabel('Full name').fill(u.name);
  await page.getByLabel('Work email').fill(u.email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/onboarding|\/app|\/w\//);
  await page.goto(await latestLink(page, u.email, '/verify-email'));
  await expect(page.getByText('Your email is verified.')).toBeVisible();
}

async function dragTo(
  page: Page,
  card: ReturnType<Page['locator']>,
  target: ReturnType<Page['locator']>,
) {
  const a = (await card.boundingBox())!;
  const b = (await target.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + 60, { steps: 15 });
  await page.mouse.up();
}

test('primary journey: sign up → workspace → invite → project → task → board → comment → notification → analytics', async ({
  browser,
}) => {
  const ownerCtx = await browser.newContext();
  const mateCtx = await browser.newContext();
  const o = await ownerCtx.newPage();
  const t = await mateCtx.newPage();

  // Owner signs up, verifies, creates a workspace
  await register(o, owner);
  await o.goto('/app');
  await o.getByLabel('Workspace name').fill('Playwright Co');
  await o.getByRole('button', { name: 'Create workspace' }).click();
  await expect(o.getByText('Your workspace is ready.')).toBeVisible();

  // Invite teammate
  await o.getByLabel('Email').fill(mate.email);
  await o.getByRole('button', { name: 'Send invite' }).click();
  await expect(o.getByText(`Invitation sent to ${mate.email}`)).toBeVisible();

  // Teammate signs up, verifies, accepts
  await register(t, mate);
  await t.goto(await latestLink(t, mate.email, '/invite/'));
  await t.getByRole('button', { name: 'Accept invitation' }).click();
  await t.waitForURL(/\/w\/[0-9a-f-]+$/);

  // Owner creates a project
  await o.getByRole('link', { name: 'Projects' }).click();
  await o.getByRole('button', { name: 'New project' }).click();
  await o.getByLabel('Name').fill('Launch Plan');
  await o.getByLabel('Key').fill('LP');
  await o.getByRole('button', { name: 'Create project' }).click();
  await expect(o.getByRole('heading', { name: 'Launch Plan' })).toBeVisible();

  // Create a task assigned to the teammate
  await o.getByRole('button', { name: 'New task' }).click();
  const dialog = o.getByRole('dialog', { name: 'New task' });
  await dialog.getByLabel('Title').fill('Write launch announcement');
  await dialog.getByLabel('Assignee', { exact: true }).selectOption({ label: mate.name });
  await dialog.getByLabel('Priority', { exact: true }).selectOption('HIGH');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  const card = o.getByRole('button', { name: /LP-1 Write launch announcement/ });
  await expect(card).toBeVisible();

  // Drag across the board to In Progress; persists after reload
  await dragTo(o, card, o.getByRole('region', { name: 'In Progress column' }));
  await expect(
    o.getByRole('region', { name: 'In Progress column' }).getByText('Write launch announcement'),
  ).toBeVisible();
  await o.waitForTimeout(500);
  await o.reload();
  await expect(
    o.getByRole('region', { name: 'In Progress column' }).getByText('Write launch announcement'),
  ).toBeVisible();

  // Comment with an @mention from the task drawer
  await o.getByRole('button', { name: /LP-1 Write launch announcement/ }).click();
  const composer = o.getByLabel('Write a comment');
  await composer.fill('Draft due Friday, ');
  await composer.pressSequentially('@Tom');
  await o
    .getByRole('listbox', { name: 'Mention suggestions' })
    .getByRole('option', { name: mate.name })
    .click();
  await o.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(o.getByText(`@${mate.name}`)).toBeVisible();
  await o.keyboard.press('Escape');

  // Teammate sees the notification (assignment + mention) in real time
  await expect(t.getByRole('button', { name: /Notifications, \d+ unread/ })).toBeVisible({
    timeout: 15_000,
  });
  await t.getByRole('button', { name: /Notifications/ }).click();
  await expect(t.getByText(/mentioned you on LP-1/)).toBeVisible();
  await t.getByText(/mentioned you on LP-1/).click();
  await expect(t.getByLabel('Task title')).toHaveValue('Write launch announcement');

  // Analytics reflect the task
  await o.getByRole('tab', { name: 'overview' }).click();
  await expect(o.getByText('Total tasks')).toBeVisible();
  await expect(o.getByRole('img', { name: `${mate.name}: 1 open, 0 overdue` })).toBeVisible();

  await o.screenshot({ path: 'e2e/screenshots/overview.png', fullPage: true });
  await o.getByRole('tab', { name: 'board' }).click();
  await o.screenshot({ path: 'e2e/screenshots/board.png' });
  await ownerCtx.close();
  await mateCtx.close();
});

test('mobile layout: sign in and open the board @mobile', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@taskflow.dev');
  await page.getByLabel('Password').fill('Demo-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(/\/w\//);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'Projects' }).click();
  await page.waitForURL(/\/projects$/);
  await page.getByRole('link', { name: /Website Relaunch/ }).click();
  await expect(page.getByRole('region', { name: 'To Do column' })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/mobile-board.png' });
});
