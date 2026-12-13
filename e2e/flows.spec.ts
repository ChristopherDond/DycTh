import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('DycTh 3D — Fluxos E2E & Acessibilidade (Fase 9)', () => {
  test('(a) abre exemplo, roda simulação e verifica saída serial/LED', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Abrir Exemplo 1' }).click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();

    // Vai para aba Serial e verifica saída ON/OFF do Blink
    await page.getByRole('tab', { name: 'Serial' }).click();
    await expect(page.getByRole('log')).toContainText(/ON|OFF/, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

  test('(b) importar .dycth.json inválido mostra erro legível sem crash', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Fechar tela inicial' }).click();

    const fileInput = page.locator('header input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'invalido.dycth.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{ "name": "Quebrado", "components": [{ "type": "nao_existe" }] }'),
    });

    await expect(page.getByRole('alert').first()).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole('alert').first()).toContainText(/inválid|Erro/i);
  });

  test('(c) importar projeto legado v1 válido e abrir na bancada', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Fechar tela inicial' }).click();

    const legacyV1 = {
      id: 'legacy-v1-test',
      name: 'Projeto Legado V1',
      description: 'Fixture v1 sem schemaVersion',
      viewMode: 'workbench',
      components: [
        { id: 'u1', type: 'arduino_uno', label: 'Uno V1', position: [0, 0, 0], rotationY: 0 },
        { id: 'l1', type: 'led', label: 'LED V1', position: [0.1, 0, 0], rotationY: 0 },
      ],
      wires: [],
    };

    const fileInput = page.locator('header input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'legado-v1.dycth.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(legacyV1)),
    });

    await expect(page.getByLabel('Nome do projeto')).toHaveValue('Projeto Legado V1');
  });

  test('(d) completa o tutorial 1 (LED + resistor)', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Iniciar Tutorial 1' }).click();
    await expect(page.getByRole('complementary', { name: 'Tutorial guiado' })).toBeVisible();

    // Carrega o circuito base do tutorial 1 (Arduino Uno + Breadboard + Resistor + LED)
    await page.getByRole('button', { name: 'Base' }).click();
    await expect(page.getByText('Passo validado!')).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Próximo' }).click();
    await expect(page.getByText('Passo validado!')).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Próximo' }).click();

    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByText('Passo validado!')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Concluir' }).click();

    await expect(page.getByRole('complementary', { name: 'Tutorial guiado' })).toBeHidden();
  });

  test('(e) abre link compartilhável #p= com diálogo de confirmação', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Abrir Exemplo 1' }).click();

    // Gera e aplica o fragmento #p= via botão Copiar link (em headless clipboard pode falhar e cair no fallback location.hash)
    await page.getByRole('button', { name: 'Copiar link' }).click();
    await expect(page).toHaveURL(/#p=/, { timeout: 5_000 }).catch(async () => {
      // Se clipboard funcionou em headless, lê o texto copiado e navega para ele
      const clip = await page.evaluate(() => {
        const nav = (globalThis as unknown as { navigator?: { clipboard?: { readText(): Promise<string> } } }).navigator;
        return nav?.clipboard ? nav.clipboard.readText() : '';
      });
      if (clip) await page.goto(clip);
    });

    // Recarrega a página com o hash #p= para validar o fluxo de abertura via URL
    const urlWithHash = page.url();
    if (urlWithHash.includes('#p=')) {
      await page.goto(urlWithHash);
    }

    await expect(page.getByRole('dialog', { name: 'Abrir projeto compartilhado?' })).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Abrir Projeto' }).click();
    await expect(page.getByRole('dialog', { name: 'Abrir projeto compartilhado?' })).toBeHidden();
  });

  test('(f) compilação não configurada/indisponível em produção degrada sem erro de rede e mantém presets/upload', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    let capabilitiesRequests = 0;
    let compileRequests = 0;

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.route('**/api/capabilities', async (route) => {
      capabilitiesRequests += 1;
      await route.fulfill({ status: 404, body: 'Not Found' });
    });
    await page.route('**/api/compile', async (route) => {
      compileRequests += 1;
      await route.fulfill({ status: 404, body: 'Not Found' });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Abrir Exemplo 1' }).click();

    await expect(page.getByText('Compilador não configurado ou indisponível neste ambiente')).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole('button', { name: 'Compilar & Carregar' })).toBeDisabled();
    await expect(page.getByLabel('Compilar automaticamente ao rodar')).toBeDisabled();

    // Botão "Tentar novamente" e upload manual continuam disponíveis
    const retryBtn = page.getByRole('button', { name: 'Tentar novamente' });
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();
    await expect(page.getByText('Compilador não configurado ou indisponível neste ambiente')).toBeVisible();
    await expect(page.getByText('Carregar .hex')).toBeVisible();

    // Execução de preset continua funcionando normalmente sem disparar /api/compile
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('tab', { name: 'Serial' }).click();
    await expect(page.getByRole('log')).toContainText(/ON|OFF/, { timeout: 30_000 });

    expect(capabilitiesRequests).toBe(0);
    expect(compileRequests).toBe(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('auditoria de acessibilidade WCAG 2.1 AA (tela inicial, bancada e diálogo de atalhos)', async ({ page }) => {
    await page.goto('/');
    const startScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(startScan.violations).toEqual([]);

    await page.getByRole('button', { name: 'Fechar tela inicial' }).click();
    const benchScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(benchScan.violations).toEqual([]);

    await page.getByRole('tab', { name: 'Serial' }).click();
    await expect(page.getByLabel('Enviar para a serial')).toBeVisible();
    await page.getByLabel('Enviar para a serial').fill('PING_E2E');
    await page.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.getByRole('log')).toContainText('> PING_E2E');
    const serialScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(serialScan.violations).toEqual([]);

    await page.getByRole('tab', { name: 'Lab & IoT' }).click();
    const labScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(labScan.violations).toEqual([]);

    await page.getByRole('button', { name: 'Atalhos de teclado' }).click();
    await expect(page.getByRole('dialog', { name: 'Atalhos de Teclado' })).toBeVisible();
    const dialogScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(dialogScan.violations).toEqual([]);
  });

  test('(g) modo de inspeção 3D (?inspect=1) audita os 35 componentes do catálogo sem erros nem violações axe', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/?inspect=1');
    await expect(page.getByRole('heading', { name: 'Inspeção 3D de Modelos & Pinos' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });

    const inspectScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(inspectScan.violations).toEqual([]);

    await page.getByRole('button', { name: 'Auditar Todos (35)' }).click();
    await expect(page.getByText('Auditados: 35/35')).toBeVisible({ timeout: 30_000 });
    const exportBtn = page.getByRole('button', { name: 'Exportar JSON (35)' });
    await expect(exportBtn).toBeEnabled();

    const [download] = await Promise.all([page.waitForEvent('download'), exportBtn.click()]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const reportJson = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
      summary: { auditedCount: number; totalCatalog: number; outOfToleranceCount: number };
      reports: Array<{ type: string; maxOverallDeviationMm: number; deviations: Array<{ label: string; deltaMm: number }> }>;
    };
    expect(reportJson.summary.auditedCount).toBe(35);
    expect(reportJson.summary.totalCatalog).toBe(35);
    expect(reportJson.summary.outOfToleranceCount).toBe(0);
    expect(reportJson.reports).toHaveLength(35);

    await page.getByRole('button', { name: 'Voltar à Bancada' }).click();
    await expect(page.getByText('DycTh 3D')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('(h) carrega .glb sob demanda com cache por tipo e conecta fio 3D entre placa e protoboard', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const glbRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/models/') && url.endsWith('.glb')) {
        glbRequests.push(url.split('/').pop() ?? url);
      }
    });

    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Abrir Exemplo 1' }).click();
    await page.waitForTimeout(800);

    // Apenas os 4 tipos usados no Exemplo 1 devem ser baixados (sem baixar os outros 31 modelos)
    const uniqueInitial = new Set(glbRequests);
    expect(uniqueInitial.size).toBe(4);
    expect(glbRequests.length).toBe(4);
    expect(uniqueInitial.has('arduino_uno.glb')).toBe(true);
    expect(uniqueInitial.has('breadboard.glb')).toBe(true);
    expect(uniqueInitial.has('resistor.glb')).toBe(true);
    expect(uniqueInitial.has('led.glb')).toBe(true);

    // Adicionar um 2º LED reutiliza o cache em memória sem novo download de led.glb
    await page.getByPlaceholder('Buscar peça...').fill('LED 5mm');
    await page.getByRole('button', { name: /LED 5mm/i }).first().click();
    await page.waitForTimeout(400);
    expect(glbRequests.length).toBe(4);
    await page.getByPlaceholder('Buscar peça...').fill('');

    // Abre Inspetor para confirmar contagem inicial de fios (6 fios no Exemplo 1)
    await page.getByRole('tab', { name: 'Inspetor' }).click();
    await expect(page.getByText('Fios Conectados (6)')).toBeVisible();

    // Muda para câmera Topo 2D para projeção determinística e liga Arduino Uno: A0 -> Protoboard: 22f
    await page.getByRole('button', { name: 'Topo 2D' }).click();
    await page.waitForTimeout(400);

    const canvas = page.locator('canvas').first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    const projectTop2D = (wx: number, wy: number, wz: number) => {
      const dz = 0.44 - wy;
      const halfH = dz * Math.tan((48 * Math.PI) / 360);
      const halfW = halfH * (box!.width / box!.height);
      return {
        x: box!.x + ((wx / halfW) * 0.5 + 0.5) * box!.width,
        y: box!.y + ((wz / halfH) * 0.5 + 0.5) * box!.height,
      };
    };

    // Arduino Uno ([-0.09, 0, 0.02]) pino A0 ([0.004, 0.012, 0.024]) -> [-0.086, 0.012, 0.044]
    const pinA0 = projectTop2D(-0.086, 0.012, 0.044);
    // Protoboard ([0.06, 0, 0.02]) furo 22f ([0.0325, 0.006, 0.0048]) -> [0.0925, 0.006, 0.0248]
    const hole22f = projectTop2D(0.0925, 0.006, 0.0248);

    await page.mouse.move(pinA0.x, pinA0.y);
    await page.waitForTimeout(150);
    await page.mouse.click(pinA0.x, pinA0.y);
    await page.waitForTimeout(150);
    await page.mouse.move(hole22f.x, hole22f.y);
    await page.waitForTimeout(150);
    await page.mouse.click(hole22f.x, hole22f.y);

    await expect(page.getByText('Fios Conectados (7)')).toBeVisible({ timeout: 5_000 });
    expect(pageErrors).toEqual([]);
  });
});
