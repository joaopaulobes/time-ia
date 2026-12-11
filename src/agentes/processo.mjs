// Roda uma CLI, entrega o prompt pelo stdin e lê a saída linha a linha (JSONL).
import { spawn, execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve as resolverCaminho } from 'node:path';

// No Windows, `claude` e `codex` instalados pelo npm são atalhos .cmd, que o Node
// não executa sem shell (e shell quebraria os argumentos em JSON). Aqui achamos o
// programa de verdade por trás do atalho: um .exe, ou o .js que o node roda.
export function resolverComando(cmd, plataforma = process.platform, env = process.env) {
  if (plataforma !== 'win32') return { cmd, prefixo: [] };
  const pastas = (env.PATH || env.Path || '').split(delimiter).filter(Boolean);
  for (const pasta of pastas) {
    const exe = join(pasta, `${cmd}.exe`);
    if (existsSync(exe)) return { cmd: exe, prefixo: [] };
    const atalho = join(pasta, `${cmd}.cmd`);
    if (!existsSync(atalho)) continue;
    const js = alvoDoAtalho(readFileSync(atalho, 'utf8'), pasta);
    if (js) return { cmd: process.execPath, prefixo: [js] };
  }
  return { cmd, prefixo: [] };
}

// Lê o .cmd que o npm gera e devolve o caminho do script ("%dp0%\node_modules\...\x.js").
export function alvoDoAtalho(texto, pasta) {
  const m = texto.match(/"%~?dp0%?\\?([^"]+?\.(?:c?js|mjs))"/i);
  if (!m) return null;
  const alvo = resolverCaminho(pasta, m[1].replace(/\\/g, '/'));
  return existsSync(alvo) ? alvo : null;
}

// execFile com o mesmo resolvedor (para comandos curtos, como `claude auth status`).
export function executar(cmd, args, opcoes = {}) {
  const r = resolverComando(cmd);
  return new Promise((ok, falha) => execFile(r.cmd, [...r.prefixo, ...args], opcoes, (e, stdout, stderr) => e ? falha(Object.assign(e, { stdout, stderr })) : ok({ stdout, stderr })));
}

export function rodarCli(cmd, args, { prompt, cwd, env, aoLinha, tempoMax = 600000 }) {
  return new Promise((resolve, reject) => {
    const r = resolverComando(cmd);
    const p = spawn(r.cmd, [...r.prefixo, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let resto = '', erro = '';
    const relogio = setTimeout(() => { p.kill('SIGTERM'); reject(new Error(`${cmd} passou de ${tempoMax / 1000}s`)); }, tempoMax);
    p.stdout.on('data', d => {
      resto += d;
      const linhas = resto.split('\n');
      resto = linhas.pop();
      for (const l of linhas) if (l.trim()) { try { aoLinha(JSON.parse(l)); } catch { /* linha que não é JSON */ } }
    });
    p.stderr.on('data', d => { erro += d; if (erro.length > 8000) erro = erro.slice(-8000); });
    p.on('error', e => { clearTimeout(relogio); reject(e.code === 'ENOENT' ? new Error(`${cmd} não está instalado`) : e); });
    p.on('close', code => {
      clearTimeout(relogio);
      if (resto.trim()) { try { aoLinha(JSON.parse(resto)); } catch {} }
      code === 0 ? resolve() : reject(new Error(`${cmd} saiu com código ${code}: ${erro.trim().split('\n').slice(-3).join(' ')}`));
    });
    p.stdin.end(prompt);
  });
}

// Tira do ambiente as chaves de API para a CLI usar o login da conta (assinatura).
export function ambienteDaConta(...chaves) {
  const env = { ...process.env };
  for (const k of chaves) delete env[k];
  return env;
}
