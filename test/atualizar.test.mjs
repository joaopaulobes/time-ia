import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificarAtualizacao, mensagemDaAtualizacao } from '../src/atualizar.mjs';

const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ident = ['-c', 'user.name=Teste', '-c', 'user.email=t@t'];

// repositório oficial (bare) + a pasta do comprador (clone) + a pasta do autor que publica
async function cenario() {
  const base = await mkdtemp(join(tmpdir(), 'atualizar-'));
  const oficial = join(base, 'oficial.git'), autor = join(base, 'autor'), comprador = join(base, 'comprador');
  g(base, 'init', '-q', '--bare', '-b', 'main', oficial);
  g(base, 'clone', '-q', oficial, autor);
  await writeFile(join(autor, 'package.json'), '{"version":"1.0.0"}');
  await writeFile(join(autor, 'app.mjs'), 'v1');
  g(autor, 'checkout', '-q', '-b', 'main');
  g(autor, 'add', '.'); g(autor, ...ident, 'commit', '-q', '-m', '✨ feat: primeira versão'); g(autor, 'push', '-q', 'origin', 'main');
  g(base, 'clone', '-q', oficial, comprador);
  const publicar = async (arquivo, conteudo, msg) => {
    await writeFile(join(autor, arquivo), conteudo);
    g(autor, 'add', '.'); g(autor, ...ident, 'commit', '-q', '-m', msg); g(autor, 'push', '-q', 'origin', 'main');
  };
  return { comprador, publicar };
}

test('em dia: nada a fazer', async () => {
  const { comprador } = await cenario();
  assert.deepEqual(await verificarAtualizacao({ pasta: comprador }), { estado: 'em-dia' });
});

test('versão nova: atualiza sozinho e lista as novidades sem o prefixo do commit', async () => {
  const { comprador, publicar } = await cenario();
  await publicar('app.mjs', 'v2', '✨ feat: anexos no painel');
  const instalacoes = [];
  const r = await verificarAtualizacao({ pasta: comprador, instalar: async (...a) => instalacoes.push(a) });
  assert.equal(r.estado, 'atualizado');
  assert.deepEqual(r.novidades, ['anexos no painel']);
  assert.equal(await readFile(join(comprador, 'app.mjs'), 'utf8'), 'v2');
  assert.equal(instalacoes.length, 0, 'sem mudança de dependências não roda npm install');
  assert.match(mensagemDaAtualizacao(r), /atualizado \(1 novidade\):\n {3}• anexos no painel/);
});

test('dependência nova: roda npm install depois de atualizar', async () => {
  const { comprador, publicar } = await cenario();
  await publicar('package.json', '{"version":"1.1.0","dependencies":{"x":"1"}}', '📦 deps: nova dependência');
  const instalacoes = [];
  const r = await verificarAtualizacao({ pasta: comprador, instalar: async (pasta, a) => instalacoes.push([pasta, a]) });
  assert.equal(r.estado, 'atualizado');
  assert.deepEqual(instalacoes, [[comprador, ['install', '--no-audit', '--no-fund']]]);
});

test('o trabalho do dono (pasta trabalho/ e config local) não impede a atualização', async () => {
  const { comprador, publicar } = await cenario();
  await mkdir(join(comprador, 'trabalho', 'sessao'), { recursive: true });
  await writeFile(join(comprador, 'trabalho', 'sessao', 'entrega.md'), '# minha entrega');
  await writeFile(join(comprador, 'time.config.local.json'), '{}');
  await publicar('app.mjs', 'v2', '🐛 fix: muse');
  assert.equal((await verificarAtualizacao({ pasta: comprador, instalar: async () => {} })).estado, 'atualizado');
  assert.equal(await readFile(join(comprador, 'trabalho', 'sessao', 'entrega.md'), 'utf8'), '# minha entrega');
});

test('arquivo do produto alterado pelo dono: avisa e NÃO sobrescreve', async () => {
  const { comprador, publicar } = await cenario();
  await writeFile(join(comprador, 'app.mjs'), 'minha mudança');
  await publicar('outro.mjs', 'x', '✨ feat: algo');
  const r = await verificarAtualizacao({ pasta: comprador });
  assert.equal(r.estado, 'alterado');
  assert.deepEqual(r.arquivos, ['app.mjs']);
  assert.equal(await readFile(join(comprador, 'app.mjs'), 'utf8'), 'minha mudança');
  assert.match(mensagemDaAtualizacao(r), /time-ia atualizar/);
});

test('sem internet ou sem git: segue sem travar', async () => {
  const { comprador } = await cenario();
  g(comprador, 'remote', 'set-url', 'origin', join(tmpdir(), 'nao-existe-' + Date.now()));
  assert.equal((await verificarAtualizacao({ pasta: comprador })).estado, 'offline');
  assert.equal((await verificarAtualizacao({ pasta: await mkdtemp(join(tmpdir(), 'sem-git-')) })).estado, 'sem-git');
  assert.equal(mensagemDaAtualizacao({ estado: 'offline' }), null);
});

test('só conferir (aplicar=false) não mexe nos arquivos', async () => {
  const { comprador, publicar } = await cenario();
  await publicar('app.mjs', 'v2', '✨ feat: x');
  const r = await verificarAtualizacao({ pasta: comprador, aplicar: false });
  assert.equal(r.estado, 'disponivel');
  assert.equal(await readFile(join(comprador, 'app.mjs'), 'utf8'), 'v1');
});
