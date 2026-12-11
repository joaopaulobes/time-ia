// Resolvedor de comandos do Windows: o atalho .cmd que o npm gera vira `node script.js`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolverComando, alvoDoAtalho } from '../src/agentes/processo.mjs';
import { expandir } from '../src/servidor.mjs';

// Conteúdo real de um atalho gerado pelo npm (cmd-shim) para o @openai/codex.
const ATALHO_NPM = `@ECHO off
GOTO start
:find_dp0
SET dp0=%~dp0
EXIT /b
:start
SETLOCAL
CALL :find_dp0
"%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*
`;

function pastaComAtalho() {
  const pasta = mkdtempSync(join(tmpdir(), 'time-ia-win-'));
  mkdirSync(join(pasta, 'node_modules/@openai/codex/bin'), { recursive: true });
  writeFileSync(join(pasta, 'node_modules/@openai/codex/bin/codex.js'), '');
  writeFileSync(join(pasta, 'codex.cmd'), ATALHO_NPM);
  return pasta;
}

test('fora do Windows o comando passa direto', () => {
  assert.deepEqual(resolverComando('codex', 'darwin'), { cmd: 'codex', prefixo: [] });
  assert.deepEqual(resolverComando('claude', 'linux'), { cmd: 'claude', prefixo: [] });
});

test('no Windows o atalho .cmd do npm vira node + script', () => {
  const pasta = pastaComAtalho();
  const r = resolverComando('codex', 'win32', { PATH: pasta });
  assert.equal(r.cmd, process.execPath);
  assert.equal(r.prefixo.length, 1);
  assert.match(r.prefixo[0].replace(/\\/g, '/'), /node_modules\/@openai\/codex\/bin\/codex\.js$/);
});

test('no Windows um .exe (instalador nativo do Claude) tem prioridade', () => {
  const pasta = pastaComAtalho();
  writeFileSync(join(pasta, 'claude.exe'), '');
  assert.deepEqual(resolverComando('claude', 'win32', { PATH: pasta }), { cmd: join(pasta, 'claude.exe'), prefixo: [] });
});

test('atalho que aponta para script inexistente não é usado', () => {
  assert.equal(alvoDoAtalho(ATALHO_NPM, mkdtempSync(join(tmpdir(), 'vazio-'))), null);
  assert.equal(alvoDoAtalho('@echo off\r\nnode algo', tmpdir()), null);
});

test('comando que não existe em lugar nenhum volta como veio', () => {
  assert.deepEqual(resolverComando('naoexiste', 'win32', { PATH: tmpdir() }), { cmd: 'naoexiste', prefixo: [] });
});

test('~ vale com barra normal e com barra invertida', () => {
  assert.ok(!expandir('~/Projetos').includes('~'));
  assert.ok(!expandir('~\\Projetos').startsWith('~'));
});

test('navegador do GPT sobe com cmd /c npx no Windows e npx direto no resto', async () => {
  const { comandoNpx } = await import('../src/orquestra.mjs');
  assert.deepEqual(comandoNpx(['-y', 'x'], 'win32'), { command: 'cmd', args: ['/c', 'npx', '-y', 'x'] });
  assert.deepEqual(comandoNpx(['-y', 'x'], 'darwin'), { command: 'npx', args: ['-y', 'x'] });
});
