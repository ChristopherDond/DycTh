import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin } from 'vite';

function runCompile(sketchDir: string, outDir: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      'arduino-cli',
      ['compile', '--fqbn', 'arduino:avr:uno', '--output-dir', outDir, sketchDir],
      { timeout: 30_000 },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (err as NodeJS.ErrnoException).code === 'ENOENT'
            ? 'arduino-cli não encontrado no PATH. Instale com: winget install ArduinoSA.CLI && arduino-cli core install arduino:avr'
            : stderr || err.message;
          reject(new Error(msg));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
  });
}

/**
 * Vite dev middleware exposing POST /api/compile to compile Arduino .ino -> .hex via local arduino-cli.
 */
export function arduinoCompilerPlugin(): Plugin {
  return {
    name: 'arduino-compiler-middleware',
    configureServer(server) {
      server.middlewares.use('/api/compile', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let body = '';
        for await (const chunk of req) body += chunk;

        res.setHeader('Content-Type', 'application/json');

        let workDir = '';
        try {
          const parsed = JSON.parse(body) as { code?: string };
          if (!parsed.code || typeof parsed.code !== 'string') {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Missing "code" string in request body' }));
            return;
          }

          workDir = await mkdtemp(join(tmpdir(), 'dycth-ino-'));
          const sketchName = 'sketch';
          const sketchDir = join(workDir, sketchName);
          const outDir = join(workDir, 'out');
          await import('node:fs/promises').then(async (fs) => {
            await fs.mkdir(sketchDir, { recursive: true });
            await fs.mkdir(outDir, { recursive: true });
          });

          await writeFile(join(sketchDir, `${sketchName}.ino`), parsed.code, 'utf8');
          const { stdout } = await runCompile(sketchDir, outDir);
          const hex = await readFile(join(outDir, `${sketchName}.ino.hex`), 'utf8');

          res.statusCode = 200;
          res.end(JSON.stringify({ hex, stdout }));
        } catch (err) {
          res.statusCode = 422;
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        } finally {
          if (workDir) {
            rm(workDir, { recursive: true, force: true }).catch(() => {});
          }
        }
      });
    },
  };
}
