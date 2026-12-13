import { expect, test } from '@playwright/test';

test('app abre na home, carrega canvas 3D ao abrir projeto e só baixa Rapier na Arena', async ({ page }) => {
  const errors: string[] = [];
  const requestedUrls: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requestedUrls.push(req.url()));

  await page.goto('/');
  await expect(page.getByText('DycTh 3D')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);

  // Abrir novo projeto leva à bancada 3D sem baixar physics-rapier
  await page.getByRole('button', { name: '+ Novo projeto' }).click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(300);
  expect(requestedUrls.some((u) => u.includes('physics-rapier'))).toBe(false);

  // Ao trocar para Arena Obstáculos, Rapier deve ser carregado sob demanda
  await page.getByRole('button', { name: 'Arena Obstáculos' }).click();
  await expect
    .poll(() => requestedUrls.some((u) => u.includes('physics-rapier')), { timeout: 15_000 })
    .toBe(true);

  expect(errors).toEqual([]);
});
