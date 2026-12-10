import { expect, test } from '@playwright/test';

test('app abre com a bancada e o canvas 3D sem baixar Rapier até ativar Arena', async ({ page }) => {
  const errors: string[] = [];
  const requestedUrls: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requestedUrls.push(req.url()));

  await page.goto('/');
  await expect(page.getByText('DycTh 3D')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });

  // Bancada vazia / sem física não deve baixar physics-rapier
  await page.getByRole('button', { name: '+ Nova Bancada' }).click();
  await page.waitForTimeout(300);
  expect(requestedUrls.some((u) => u.includes('physics-rapier'))).toBe(false);

  // Ao trocar para Arena Obstáculos, Rapier deve ser carregado sob demanda
  await page.getByRole('button', { name: 'Arena Obstáculos' }).click();
  await expect
    .poll(() => requestedUrls.some((u) => u.includes('physics-rapier')), { timeout: 15_000 })
    .toBe(true);

  expect(errors).toEqual([]);
});
