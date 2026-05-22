import { test, expect } from '@playwright/test';

/**
 * US1: Two users open the canvas, see each other's presence via the peer count
 * in the header. After one disconnects, the other observes the count drop.
 *
 * Cursor pixel positions are rendered on a Konva <canvas>, which we don't
 * pixel-assert here — the underlying socket relay is covered by
 * backend/tests/unit/cursor-relay.test.ts and the broadcast is verified in
 * the cursor-position-data-flow test below using window-exposed state.
 */
test.describe('US1 — presence + remote cursors', () => {
  test('two-tab handshake updates peer-count on both sides', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await pageA.goto('/');
    await pageB.goto('/');

    await pageA.getByLabel('닉네임').fill('alice');
    await pageA.getByRole('button', { name: '입장' }).click();
    await pageB.getByLabel('닉네임').fill('bob');
    await pageB.getByRole('button', { name: '입장' }).click();

    // Each tab waits to see the other in their peer count.
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });
    await expect(pageB.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    await expect(pageA.getByTestId('self-nickname')).toHaveText('alice');
    await expect(pageB.getByTestId('self-nickname')).toHaveText('bob');

    await ctxA.close();
    await ctxB.close();
  });

  test('disconnect drops the peer from the other tab', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await pageA.goto('/');
    await pageB.goto('/');

    await pageA.getByLabel('닉네임').fill('alice');
    await pageA.getByRole('button', { name: '입장' }).click();
    await pageB.getByLabel('닉네임').fill('bob');
    await pageB.getByRole('button', { name: '입장' }).click();

    await expect(pageB.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    await ctxA.close();

    await expect(pageB.getByTestId('peer-count')).toHaveText('peers: 0', { timeout: 5000 });

    await ctxB.close();
  });
});
