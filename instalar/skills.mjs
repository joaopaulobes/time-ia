#!/usr/bin/env node
// Instala o pacote de skills do Time de IA no Claude Code (Mac, Windows e Linux).
//
//   node instalar/skills.mjs            instala tudo (ou atualiza o que já existe)
//   node instalar/skills.mjs --listar   só mostra o que seria instalado
//
// Cada skill de terceiros vem do repositório original do autor (git clone),
// fica em ~/.claude/vendor-skills/<pacote> e ganha um atalho em ~/.claude/skills/<nome>.
// Skill que você já tem com o mesmo nome NUNCA é sobrescrita.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, lstatSync, readlinkSync, cpSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const claude = join(homedir(), '.claude');
const pastaSkills = join(claude, 'skills');
const pastaVendor = join(claude, 'vendor-skills');
const manifesto = JSON.parse(readFileSync(join(raiz, 'instalar', 'pacote-de-skills.json'), 'utf8'));
const soListar = process.argv.includes('--listar');
const windows = process.platform === 'win32';

const cor = (c, t) => process.stdout.isTTY ? `\x1b[${c}m${t}\x1b[0m` : t;
const ok = t => console.log(cor(32, '  ✓ ') + t);
const pulo = t => console.log(cor(33, '  • ') + t);
const erro = t => console.log(cor(31, '  ✗ ') + t);

function git(args, cwd) {
  execFileSync('git', args, { cwd, stdio: ['ignore', 'ignore', 'pipe'] });
}

// Atalho de pasta: symlink no Mac/Linux, "junction" no Windows (não pede administrador).
function ligar(alvo, atalho) {
  if (existsSync(atalho) || ehLink(atalho)) {
    if (ehLink(atalho) && readlinkSync(atalho).replace(/[\\/]+$/, '') === alvo.replace(/[\\/]+$/, '')) return 'igual';
    return 'existe';
  }
  try { symlinkSync(alvo, atalho, windows ? 'junction' : 'dir'); return 'novo'; }
  catch { cpSync(alvo, atalho, { recursive: true }); return 'copia'; }
}
function ehLink(p) { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } }

function instalarSkillPropria() {
  const alvo = join(raiz, 'skills', 'time-ia');
  const r = ligar(alvo, join(pastaSkills, 'time-ia'));
  if (r === 'existe') pulo('time-ia (você já tem uma skill com esse nome, mantive a sua)');
  else ok('time-ia — a skill que ensina o Claude Code a chamar o time');
}

function main() {
  let total = 0, novas = 0, puladas = 0;
  console.log(cor(1, '\nPacote de skills do Time de IA\n'));
  if (soListar) {
    for (const p of manifesto.pacotes) {
      console.log(cor(1, `${p.repo}`) + cor(2, `  (${p.licenca})`));
      for (const nome of Object.keys(p.skills)) console.log('   ' + nome);
    }
    return;
  }
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); }
  catch { erro('git não encontrado. Instale o git e rode de novo.'); process.exit(1); }
  mkdirSync(pastaSkills, { recursive: true });
  mkdirSync(pastaVendor, { recursive: true });
  instalarSkillPropria();

  for (const p of manifesto.pacotes) {
    const destino = join(pastaVendor, p.id);
    try {
      if (existsSync(join(destino, '.git'))) git(['pull', '-q', '--ff-only'], destino);
      else git(['clone', '-q', '--depth', '1', '--branch', p.branch, p.repo, destino]);
    } catch (e) {
      erro(`${p.repo} — não consegui baixar (${String(e.stderr || e.message).trim().split('\n').pop()})`);
      continue;
    }
    console.log(cor(2, `\n${p.repo} · ${p.licenca}`));
    for (const [nome, sub] of Object.entries(p.skills)) {
      total++;
      const alvo = sub === '.' ? destino : join(destino, ...sub.split('/'));
      if (!existsSync(alvo)) { erro(`${nome} — sumiu do repositório do autor`); continue; }
      const r = ligar(alvo, join(pastaSkills, nome));
      if (r === 'existe') { puladas++; pulo(`${nome} (já existe uma sua, mantive)`); }
      else { if (r !== 'igual') novas++; ok(nome); }
    }
  }
  console.log(`\n${cor(1, `${total} skills`)} no pacote · ${novas} novas · ${puladas} mantidas como estavam`);
  console.log('Abra uma sessão nova do Claude Code para ele enxergar as skills.\n');
}

main();
