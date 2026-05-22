import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

async function resetBackend(request: APIRequestContext): Promise<void> {
  const res = await request.post('http://127.0.0.1:3001/test/reset');
  if (!res.ok()) throw new Error(`reset failed: ${res.status()}`);
}

async function enterCanvas(page: Page, nickname: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('닉네임').fill(nickname);
  await page.getByRole('button', { name: '입장' }).click();
  await expect(page.getByTestId('status')).toHaveText('online', { timeout: 5000 });
}

test.describe('FR-017 — disconnect / reconnect', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
  });

  test('client status flips to offline when context goes offline; tab B sees presence drop', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });
    await expect(pageB.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    // Cut A's network. Socket.io detects, status flips to offline.
    await ctxA.setOffline(true);

    await expect(pageA.getByTestId('status')).toHaveText('offline', { timeout: 10000 });
    // B sees A's presence drop
    await expect(pageB.getByTestId('peer-count')).toHaveText('peers: 0', { timeout: 10000 });

    await ctxA.close();
    await ctxB.close();
  });

  test('input is blocked while offline: shape clicks while offline do not reach the server', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    // A goes offline and waits for status to update
    await ctxA.setOffline(true);
    await expect(pageA.getByTestId('status')).toHaveText('offline', { timeout: 10000 });

    // A tries to add a shape — should be no-op because tool's `active` is false when status is offline
    await pageA.getByTestId('tool-rect').click();
    await pageA.mouse.click(400, 400);

    // Bring A back online
    await ctxA.setOffline(false);
    await expect(pageA.getByTestId('status')).toHaveText('online', { timeout: 10000 });

    // After reconnect, B should still see 0 shapes (offline edit was discarded / never sent)
    await pageA.waitForTimeout(500);
    await expect(pageB.getByTestId('shapes-count')).toHaveText('shapes: 0');
    await expect(pageA.getByTestId('shapes-count')).toHaveText('shapes: 0');

    await ctxA.close();
    await ctxB.close();
  });
});
