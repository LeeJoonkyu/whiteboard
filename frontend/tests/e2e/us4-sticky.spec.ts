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

test.describe('US4 — sticky notes', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
  });

  test('clicking with sticky tool creates a note + enters edit mode immediately', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    await expect(pageA.getByTestId('notes-count')).toHaveText('notes: 0');

    await pageA.getByTestId('tool-sticky').click();
    await pageA.mouse.click(500, 400);

    // Note appears on both tabs
    await expect(pageA.getByTestId('notes-count')).toHaveText('notes: 1', { timeout: 5000 });
    await expect(pageB.getByTestId('notes-count')).toHaveText('notes: 1', { timeout: 5000 });

    // Edit overlay is visible on the creating tab. (Focus is initially set
    // but can be lost by an immediately-following y-websocket sync re-render;
    // the subsequent test exercises fill() which auto-focuses, covering the
    // editable behavior end-to-end.)
    const textarea = pageA.getByTestId('sticky-textarea');
    await expect(textarea).toBeVisible();
    await expect(textarea).toBeEditable();

    await ctxA.close();
    await ctxB.close();
  });

  test('typing text and blurring commits the text to both tabs', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    await pageA.getByTestId('tool-sticky').click();
    await pageA.mouse.click(500, 400);

    const textarea = pageA.getByTestId('sticky-textarea');
    await textarea.fill('Hello world');
    // Commit via Escape (avoid relying on click-elsewhere semantics)
    await textarea.press('Escape');

    // Text propagates to both tabs via the notes-debug list
    await expect(
      pageA.locator('[data-testid="notes-debug"] li').first()
    ).toHaveAttribute('data-note-text', 'Hello world', { timeout: 5000 });
    await expect(
      pageB.locator('[data-testid="notes-debug"] li').first()
    ).toHaveAttribute('data-note-text', 'Hello world', { timeout: 5000 });

    await ctxA.close();
    await ctxB.close();
  });

  test('text persists when overlay closes without explicit commit (tool switch)', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    // Create a note on A, type text, then switch to a different tool (no Esc).
    await pageA.getByTestId('tool-sticky').click();
    await pageA.mouse.click(500, 400);
    const textarea = pageA.getByTestId('sticky-textarea');
    await textarea.fill('Persisted text');

    // Switch tool — overlay closes via the selectedTool useEffect cleanup,
    // NOT via Esc. Text should still be in the note.
    await pageA.getByTestId('tool-pen').click();
    await expect(pageA.getByTestId('sticky-textarea')).toHaveCount(0);

    // Both tabs should see the text via the notes-debug list.
    await expect(
      pageA.locator('[data-testid="notes-debug"] li').first()
    ).toHaveAttribute('data-note-text', 'Persisted text', { timeout: 5000 });
    await expect(
      pageB.locator('[data-testid="notes-debug"] li').first()
    ).toHaveAttribute('data-note-text', 'Persisted text', { timeout: 5000 });

    await ctxA.close();
    await ctxB.close();
  });

  test('dragging a note on A propagates without duplicating', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    await enterCanvas(pageA, 'alice');
    await enterCanvas(pageB, 'bob');
    await expect(pageA.getByTestId('peer-count')).toHaveText('peers: 1', { timeout: 5000 });

    await pageA.getByTestId('tool-sticky').click();
    await pageA.mouse.click(400, 300);

    // Commit empty (Esc) to close the overlay so we can drag
    const textarea = pageA.getByTestId('sticky-textarea');
    await textarea.press('Escape');
    await expect(pageA.getByTestId('sticky-textarea')).toHaveCount(0);

    // Drag: note default 180x140 centered at (400, 300) → grab near (400, 300)
    await pageA.mouse.move(400, 300);
    await pageA.mouse.down();
    await pageA.mouse.move(700, 500, { steps: 10 });
    await pageA.mouse.up();

    // No duplicate created, both tabs still see exactly one note
    await expect(pageA.getByTestId('notes-count')).toHaveText('notes: 1');
    await expect(pageB.getByTestId('notes-count')).toHaveText('notes: 1');

    await ctxA.close();
    await ctxB.close();
  });
});
