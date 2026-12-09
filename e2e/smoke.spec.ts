import { expect, test } from '@playwright/test';

test('app abre com a bancada e o canvas 3D', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.getByText('DycTh 3D')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});
