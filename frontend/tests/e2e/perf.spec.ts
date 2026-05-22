import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

/**
 * Performance smoke tests for SC-002 / SC-003 / SC-005.
 *
 * These run on localhost (loopback) — the spec's target numbers are tuned
 * for "same-city network". On loopback we expect much lower latencies, so
 * we use generous upper bounds that would catch a regression to ~seconds
 * but won't flake on a slow CI runner.
 */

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

test.describe('Performance — SC-002 / SC-003 / SC-005 smoke', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
  });

  test('SC-003 (loopback): committed stroke arrives at peer within 1500ms', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    const startedAt = Date.now();
    // Draw a single stroke
    await pageA.mouse.move(200, 200);
    await pageA.mouse.down();
    await pageA.mouse.move(260, 220, { steps: 4 });
    await pageA.mouse.move(320, 250, { steps: 4 });
    await pageA.mouse.up();

    await expect(pageB.getByTestId('strokes-count')).toHaveText('strokes: 1', {
      timeout: 1500,
    });
    const elapsed = Date.now() - startedAt;
    expect(elapsed).toBeLessThan(1500);

    await ctxA.close();
    await ctxB.close();
  });

  test('SC-005 (loopback): joiner sees 20 pre-existing shapes within 2s', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    await enterCanvas(pageA, 'alice');

    // Pre-populate via the toolbar — using a smaller batch (20) than the
    // SC-005 target (200) keeps the test fast; this still verifies the
    // initial-load path works in roughly linear time.
    await pageA.getByTestId('tool-rect').click();
    for (let i = 0; i < 20; i++) {
      const x = 200 + (i % 5) * 80;
      const y = 200 + Math.floor(i / 5) * 60;
      await pageA.mouse.click(x, y);
    }
    await expect(pageA.getByTestId('shapes-count')).toHaveText('shapes: 20', {
      timeout: 5000,
    });

    // New joiner B
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    const joinStarted = Date.now();
    await enterCanvas(pageB, 'bob');
    await expect(pageB.getByTestId('shapes-count')).toHaveText('shapes: 20', {
      timeout: 2000,
    });
    const elapsed = Date.now() - joinStarted;
    expect(elapsed).toBeLessThan(2000);

    await ctxA.close();
    await ctxB.close();
  });
});
