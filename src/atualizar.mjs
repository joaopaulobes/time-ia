// Atualização automática: ao abrir, o Time de IA confere o repositório oficial e,
// se houver versão nova, se atualiza sozinho (git pull só para a frente).
// Nunca bloqueia: sem internet, sem git ou com alterações locais, só segue como está.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

const git = (pasta, args, tempo = 20000) => new Promise((ok, falha) =>
  execFile('git', args, { cwd: pasta, timeout: tempo, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
    (e, stdout, stderr) => e ? falha(Object.assign(e, { stderr })) : ok(stdout.trim())));

const npm = (pasta, args) => new Promise((ok, falha) =>
  execFile(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { cwd: pasta, timeout: 300000, shell: process.platform === 'win32' },
    e => e ? falha(e) : ok()));

// Arquivos que o próprio uso cria e que não contam como "alteração local".
const IGNORAR = [/^trabalho\//, /^time\.config\.local\.json$/, /^node_modules(\/|$)/];

export async function verificarAtualizacao({ pasta = RAIZ, ramo = 'main', aplicar = true, instalar = npm } = {}) {
  if (!existsSync(join(pasta, '.git'))) return { estado: 'sem-git' };
  try {
    await git(pasta, ['fetch', '--quiet', 'origin', ramo], 15000);
  } catch { return { estado: 'offline' }; }
  const atras = Number(await git(pasta, ['rev-list', '--count', `HEAD..origin/${ramo}`]));
  if (!atras) return { estado: 'em-dia' };
  const novidades = (await git(pasta, ['log', '--no-merges', '--format=%s', `HEAD..origin/${ramo}`]))
    .split('\n').filter(Boolean).map(l => l.replace(/^\S+\s+\w+:\s*/, '')).slice(0, 8);
  if (!aplicar) return { estado: 'disponivel', atras, novidades };

  const sujo = (await git(pasta, ['status', '--porcelain'])).split('\n').filter(Boolean)
    .map(l => l.replace(/^\s*\S+\s+/, '')).filter(f => !IGNORAR.some(r => r.test(f)));
  if (sujo.length) return { estado: 'alterado', atras, novidades, arquivos: sujo };

  const antes = await git(pasta, ['rev-parse', 'HEAD']);
  try {
    await git(pasta, ['merge', '--ff-only', '--quiet', `origin/${ramo}`]);
  } catch { return { estado: 'divergente', atras, novidades }; }
  const mudou = (await git(pasta, ['diff', '--name-only', antes, 'HEAD'])).split('\n');
  if (mudou.some(f => f === 'package.json' || f === 'package-lock.json')) await instalar(pasta, ['install', '--no-audit', '--no-fund']);
  return { estado: 'atualizado', atras, novidades, de: antes.slice(0, 7), para: (await git(pasta, ['rev-parse', '--short', 'HEAD'])) };
}

// Uma linha para o terminal; null quando não há nada a dizer.
export function mensagemDaAtualizacao(r) {
  const n = r.novidades?.length || r.atras; // conta as novidades de verdade, não os commits de merge
  const lista = r.novidades?.length ? `\n${r.novidades.map(n => `   • ${n}`).join('\n')}` : '';
  if (r.estado === 'atualizado') return `✨ Time de IA atualizado (${n} novidade${n > 1 ? 's' : ''}):${lista}`;
  if (r.estado === 'alterado') return `⚠️  Há uma versão nova, mas você alterou arquivos do Time de IA (${r.arquivos.slice(0, 3).join(', ')}). Rode "time-ia atualizar" depois de guardar suas mudanças.${lista}`;
  if (r.estado === 'divergente') return '⚠️  Há uma versão nova, mas a sua pasta tem commits próprios. Atualize com "git pull" dentro da pasta do Time de IA.';
  if (r.estado === 'disponivel') return `Há uma versão nova do Time de IA (${n} novidade${n > 1 ? 's' : ''}). Rode "time-ia atualizar".${lista}`;
  return null;
}
