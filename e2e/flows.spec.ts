import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const EXAMPLE_1_NAME = 'Arduino Uno: LED + Resistor na Protoboard';

async function openExample1FromHome(page: Page) {
  await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: `Abrir ${EXAMPLE_1_NAME}` }).click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
}

test.describe('DycTh 3D — Fluxos E2E & Acessibilidade (Fase 9 + Etapas B & E)', () => {
  test('(a) abre exemplo da home, roda simulação e verifica saída serial/LED', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await openExample1FromHome(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();

    // Vai para aba Serial e verifica saída ON/OFF do Blink
    await page.getByRole('tab', { name: 'Serial' }).click();
    await expect(page.getByRole('log')).toContainText(/ON|OFF/, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

  test('(b) importar .dycth.json inválido mostra erro legível sem crash', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: '+ Novo projeto' }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });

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
    await page.getByRole('button', { name: '+ Novo projeto' }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });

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

  test('(d) completa o tutorial 1 (LED + resistor) a partir da home', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Iniciar tutorial: 1\. LED \+ Resistor/i }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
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

  test('(e) abre link compartilhável #p= com diálogo de confirmação a partir da home', async ({ page }) => {
    await page.goto('/');
    await openExample1FromHome(page);

    // Gera e aplica o fragmento #p= via botão Copiar link (em headless clipboard pode falhar e cair no fallback location.hash)
    await page.getByRole('button', { name: 'Copiar link' }).click();
    await expect(page).toHaveURL(/#p=/, { timeout: 5_000 }).catch(async () => {
      const clip = await page.evaluate(() => {
        const nav = (globalThis as unknown as { navigator?: { clipboard?: { readText(): Promise<string> } } }).navigator;
        return nav?.clipboard ? nav.clipboard.readText() : '';
      });
      if (clip) await page.goto(clip);
    });

    const urlWithHash = page.url();
    if (urlWithHash.includes('#p=')) {
      await page.goto(urlWithHash);
    }

    await expect(page.getByRole('dialog', { name: 'Abrir projeto compartilhado?' })).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Abrir Projeto' }).click();
    await expect(page.getByRole('dialog', { name: 'Abrir projeto compartilhado?' })).toBeHidden();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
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
    await openExample1FromHome(page);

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

  test('auditoria de acessibilidade WCAG 2.1 AA (home Meus projetos, bancada e diálogo de atalhos)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible();
    const homeScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(homeScan.violations).toEqual([]);

    await openExample1FromHome(page);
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
    await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible();
    // Na home nenhum .glb deve ser baixado antes de abrir um projeto
    expect(glbRequests).toEqual([]);

    await openExample1FromHome(page);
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

  test('(i) Etapa B: ciclo home -> bancada -> editar -> voltar preserva alterações e ações de card funcionam', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);

    // Abre Exemplo 1 -> vai para bancada
    await openExample1FromHome(page);
    await page.waitForTimeout(400);

    // Edita nome e adiciona um 2º LED sem salvar ainda, depois volta à Home e retorna à bancada
    await page.getByLabel('Nome do projeto').fill('Circuito Etapa B');
    await page.getByPlaceholder('Buscar peça...').fill('LED 5mm');
    await page.getByRole('button', { name: /LED 5mm/i }).first().click();
    await page.getByPlaceholder('Buscar peça...').fill('');

    await page.getByRole('button', { name: 'Início' }).click();
    await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible();

    // Voltar à bancada preserva alterações não salvas (nome + 5 peças)
    await page.getByRole('button', { name: 'Voltar à bancada' }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Nome do projeto')).toHaveValue('Circuito Etapa B');

    // Salva o projeto (captura miniatura do R3F) e volta à Home
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByText('Projeto salvo com sucesso!')).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Início' }).click();

    // Card aparece em Meus projetos com miniatura raster e ações
    const card = page.locator('article[aria-label="Circuito Etapa B"]');
    await expect(card).toBeVisible();
    const imgSrc = await card.locator('img').getAttribute('src');
    expect(imgSrc).toMatch(/^data:image\/(webp|jpeg);base64,/);

    // Auditoria axe com cards salvos visíveis
    const homeWithCardsScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(homeWithCardsScan.violations).toEqual([]);

    // Renomear via diálogo
    await page.getByRole('button', { name: 'Renomear Circuito Etapa B' }).click();
    await expect(page.getByRole('dialog', { name: 'Renomear projeto' })).toBeVisible();
    await page.getByLabel('Novo nome').fill('Circuito Renomeado');
    await page.getByRole('button', { name: 'Salvar nome' }).click();
    await expect(page.locator('article[aria-label="Circuito Renomeado"]')).toBeVisible();

    // Duplicar
    await page.getByRole('button', { name: 'Duplicar Circuito Renomeado' }).click();
    await expect(page.locator('article[aria-label="Circuito Renomeado (Cópia)"]')).toBeVisible();

    // Busca por nome filtra e limpa
    await page.getByLabel('Buscar projetos por nome').fill('Cópia');
    await expect(page.locator('article[aria-label="Circuito Renomeado (Cópia)"]')).toBeVisible();
    await expect(page.locator('article[aria-label="Circuito Renomeado"]')).toHaveCount(0);
    await page.getByLabel('Buscar projetos por nome').fill('');

    // Excluir com confirmação
    await page.getByRole('button', { name: 'Excluir Circuito Renomeado (Cópia)' }).click();
    await expect(page.getByRole('dialog', { name: 'Excluir projeto?' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
    await expect(page.locator('article[aria-label="Circuito Renomeado (Cópia)"]')).toHaveCount(0);
    await expect(page.locator('article[aria-label="Circuito Renomeado"]')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('(j) Etapa B: exportar todos e importar backup (válido restaura; inválido rejeita sem estado parcial)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await openExample1FromHome(page);
    await page.waitForTimeout(400);
    await page.getByLabel('Nome do projeto').fill('Projeto Backup E2E');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page.getByText('Projeto salvo com sucesso!')).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Início' }).click();

    await expect(page.locator('article[aria-label="Projeto Backup E2E"]')).toBeVisible();

    // Exportar todos (único .json com projetos + miniaturas)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar todos' }).click(),
    ]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const backupBuffer = Buffer.concat(chunks);
    const backupJson = JSON.parse(backupBuffer.toString('utf8')) as {
      format: string;
      projects: Array<{ id: string; name: string }>;
      thumbnails: Record<string, string>;
    };
    expect(backupJson.format).toBe('dycth-backup');
    expect(backupJson.projects).toHaveLength(1);
    expect(backupJson.projects[0].name).toBe('Projeto Backup E2E');
    const savedId = backupJson.projects[0].id;
    expect(backupJson.thumbnails[savedId]).toMatch(/^data:image\/(webp|jpeg);base64,/);

    // Excluir projeto salvo para ficar com Meus projetos vazio
    await page.getByRole('button', { name: 'Excluir Projeto Backup E2E' }).click();
    await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
    await expect(page.getByText('Você ainda não salvou nenhum projeto neste navegador.')).toBeVisible();

    // Tentar importar backup inválido (1 válido + 1 inválido): mostra relatório e NÃO monta estado parcial
    const invalidBackup = {
      format: 'dycth-backup',
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      projects: [
        backupJson.projects[0],
        {
          schemaVersion: 2,
          id: 'broken-id',
          name: 'Projeto Quebrado',
          description: 'Inválido',
          viewMode: 'workbench',
          components: [{ id: 'x', type: 'nao_existe', label: 'X', position: [0, 0, 0], rotationY: 0 }],
          wires: [],
        },
      ],
      thumbnails: backupJson.thumbnails,
    };

    const backupInput = page.locator('input[aria-label="Selecionar arquivo de backup"]');
    await backupInput.setInputFiles({
      name: 'backup-quebrado.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(invalidBackup)),
    });

    await expect(page.getByRole('alert').first()).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole('alert').first()).toContainText(/Backup inválido/i);
    await expect(page.getByRole('alert').first()).toContainText(/Projeto Quebrado/i);
    // Estado permanece vazio (nunca parcial)
    await expect(page.locator('article[aria-label="Projeto Backup E2E"]')).toHaveCount(0);

    // Importar o backup válido exportado -> restaura projeto + miniatura
    await backupInput.setInputFiles({
      name: 'dycth-backup-valido.json',
      mimeType: 'application/json',
      buffer: backupBuffer,
    });

    await expect(page.getByText('Backup importado: 1 projeto restaurado.')).toBeVisible({ timeout: 5_000 });
    const restoredCard = page.locator('article[aria-label="Projeto Backup E2E"]');
    await expect(restoredCard).toBeVisible();
    const restoredThumb = await restoredCard.locator('img').getAttribute('src');
    expect(restoredThumb).toBe(backupJson.thumbnails[savedId]);

    // Abrir projeto restaurado leva à bancada com os dados intactos
    await page.getByRole('button', { name: 'Abrir Projeto Backup E2E' }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Nome do projeto')).toHaveValue('Projeto Backup E2E');

    expect(pageErrors).toEqual([]);
  });

  test('(k) i18n: auto-detects English for en-US browsers, passes axe WCAG 2.1 AA, and toggles EN <-> PT', async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    try {
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page).toHaveTitle('DycTh — 3D Robotics & IoT Simulator');
      await expect(page.getByRole('heading', { name: 'My projects', level: 1 })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('button', { name: '+ New project' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Examples' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Tutorials' })).toBeVisible();
      await expect(page.getByRole('contentinfo')).toContainText('Built by Christopher Dondici');
      await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/ChristopherDond');
      await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/in/christopherdondici/');

      const homeEnScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(homeEnScan.violations).toEqual([]);

      // Open example in English and verify workbench UI + axe accessibility
      await page.getByRole('button', { name: 'Open Arduino Uno: LED + Resistor on Breadboard' }).click();
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('button', { name: '3D Workbench' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Obstacle Arena' })).toBeVisible();
      await expect(page.getByText('3D Parts')).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Code' })).toBeVisible();
      await expect(page.getByRole('tab', { name: 'Inspector' })).toBeVisible();

      const benchEnScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(benchEnScan.violations).toEqual([]);

      // Switch to Portuguese via header button and verify persistence across reload
      await page.getByRole('button', { name: 'Mudar idioma para Português' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
      await expect(page.getByRole('button', { name: 'Bancada 3D' })).toBeVisible();

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
      await expect(page.getByRole('heading', { name: 'Meus projetos', level: 1 })).toBeVisible();

      // Switch back to English
      await page.getByRole('button', { name: 'Switch language to English' }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { name: 'My projects', level: 1 })).toBeVisible();

      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
