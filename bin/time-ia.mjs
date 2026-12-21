#!/usr/bin/env node
// time-ia                               abre a tela do time (digite a tarefa nela)
// time-ia "tarefa"                      o time EXECUTA a tarefa (pasta de trabalho própria)
// time-ia -p ~/Projetos/x "tarefa"         o time executa dentro do projeto x
// time-ia --debate "tarefa"             o time debate e entrega um documento
// time-ia verificar                     confere as três contas
// time-ia atualizar                     baixa a versão nova (também acontece sozinho ao abrir)
import { execFile, spawn } from 'node:child_process';
import { verificarAtualizacao, mensagemDaAtualizacao } from '../src/atualizar.mjs';

const COR = { claude: '\x1b[38;5;209m', gpt: '\x1b[38;5;78m', muse: '\x1b[38;5;141m', voce: '\x1b[38;5;75m' };
const R = '\x1b[0m', CINZA = '\x1b[90m';
const NOME = { claude: 'Claude', gpt: 'GPT', muse: 'Muse', voce: 'Você' };
let args = process.argv.slice(2);
let projeto = null, modo = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '-p' || args[i] === '--projeto') { projeto = args[i + 1]; args.splice(i, 2); i--; }
  else if (args[i] === '--debate' || args[i] === '--debater') { modo = 'debater'; args.splice(i, 1); i--; }
  else if (args[i] === '--executar') { modo = 'executar'; args.splice(i, 1); i--; }
}
if (projeto === '.') projeto = process.cwd();

if (args[0] === '--help' || args[0] === '-h' || args[0] === 'ajuda') {
  console.log(`Time de IA — Claude, GPT e Muse trabalhando juntos (por João Paulo — @joaopaulobes)

  time-ia                              abre a tela do time
  time-ia "tarefa"                     o time executa a tarefa (pasta de trabalho própria)
  time-ia -p ~/Projetos/x "tarefa"     o time executa dentro do projeto x (-p . = pasta atual)
  time-ia --debate "tarefa"            o time debate e entrega um documento
  time-ia verificar                    confere as contas do Claude, GPT e Muse
  time-ia atualizar                    baixa a versão nova (ao abrir, ele já confere sozinho)
  time-ia --version                    mostra a versão`);
  process.exit(0);
}
if (args[0] === '--version' || args[0] === '-v') {
  const { readFile } = await import('node:fs/promises');
  console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);
  process.exit(0);
}

// Atualização: confere o repositório oficial antes de carregar o resto do código.
// Se atualizou, reabre o próprio comando para já rodar a versão nova.
if (args[0] === 'atualizar') {
  const r = await verificarAtualizacao();
  console.log(mensagemDaAtualizacao(r) || ({ 'em-dia': '✅ O Time de IA já está na versão mais nova.', offline: '⚠️  Sem conexão com o GitHub agora: tente de novo mais tarde.', 'sem-git': '⚠️  Esta pasta não veio do git clone: reinstale seguindo o INSTALAR.md.' }[r.estado]));
  process.exit(r.estado === 'atualizado' || r.estado === 'em-dia' ? 0 : 1);
}
if (!process.env.TIME_SEM_ATUALIZAR && !process.env.TIME_ATUALIZADO) {
  const r = await verificarAtualizacao().catch(() => ({ estado: 'erro' }));
  const msg = mensagemDaAtualizacao(r);
  if (msg) console.log(msg + '\n');
  if (r.estado === 'atualizado') {
    const filho = spawn(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, TIME_ATUALIZADO: '1' } });
    filho.on('exit', code => process.exit(code ?? 0));
    await new Promise(() => {});
  }
}
const { iniciarServidor, verificar, carregarConfig } = await import('../src/servidor.mjs');

if (args[0] === 'verificar') {
  const s = await verificar();
  for (const [id, r] of Object.entries(s)) console.log(`${r.ok ? '✅' : '❌'} ${COR[id]}${NOME[id].padEnd(7)}${R} ${r.info}`);
  process.exit(Object.values(s).every(r => r.ok) ? 0 : 1);
}

const config = await carregarConfig();
const { escolherPorta } = await import('../src/porta.mjs');
let aberto;
try {
  // outro programa na 4747 não é o time: segue para a próxima porta livre
  ({ porta: config.porta, aberto } = await escolherPorta(config.porta, { faixa: process.env.TIME_PORTA ? 1 : undefined }));
} catch (e) { console.error(`❌ ${e.message}`); process.exit(1); }
const url = `http://127.0.0.1:${config.porta}`;
const tarefa = args.join(' ').trim();

if (aberto) {
  // já tem um time rodando: só manda a tarefa para ele
  if (tarefa) {
    const r = await fetch(`${url}/tarefa`, { method: 'POST', body: JSON.stringify({ texto: tarefa, modo, projeto }) }).then(r => r.json());
    if (r.erro) { console.error(`❌ ${r.erro}`); process.exit(1); }
    console.log(r.modo === 'intervencao' ? 'Recado entregue ao time no meio do trabalho.' : `Tarefa enviada. Acompanhe em ${url}`);
  } else abrir(url);
  process.exit(0);
}

const { comecar } = await iniciarServidor({
  porta: config.porta,
  aoEvento: ev => {
    const quem = ev.agente ? `${COR[ev.agente] || ''}${NOME[ev.agente] || ev.agente}${R}` : '';
    if (ev.tipo === 'fase') console.log(`\n${CINZA}── ${ev.fase.toUpperCase()} ──${R}`);
    if (ev.tipo === 'inicio') console.log(`${quem} ${CINZA}está trabalhando…${R}`);
    if (ev.tipo === 'acao') console.log(`  ${CINZA}${NOME[ev.agente]} › ${ev.texto}${R}`);
    if (ev.tipo === 'fim') console.log(`${quem} ${CINZA}(${(ev.ms / 1000).toFixed(0)}s)${R}\n${ev.texto.split('\n').slice(0, 6).join('\n')}${ev.texto.split('\n').length > 6 ? `\n${CINZA}…${R}` : ''}`);
    if (ev.tipo === 'mensagem') console.log(`${CINZA}  ${NOME[ev.de]} → ${NOME[ev.para]}: ${ev.texto.slice(0, 100)}${R}`);
    if (ev.tipo === 'erro') console.log(`⚠️  ${quem} ficou de fora: ${ev.texto}`);
    if (ev.tipo === 'concluido') console.log(`\n✅ Entrega pronta: ${ev.arquivo}`);
    if (ev.tipo === 'segmento') console.log(`${quem}\n${ev.texto.split('\n').slice(0, 4).join('\n')}`);
    if (ev.tipo === 'fase' && ev.resumo) console.log(`${CINZA}   ${ev.resumo}${R}`);
    if (ev.tipo === 'fala') console.log(`${COR.voce}Você${R} (recado entregue): ${ev.texto}`);
    if (ev.tipo === 'falhou') console.log(`\n❌ ${ev.texto}`);
  },
});
console.log(`Time de IA no ar: ${url}  (Ctrl+C para fechar)`);
abrir(url);
if (tarefa) await comecar(tarefa, { modo, projeto }).catch(e => { console.error(`❌ ${e.message}`); process.exit(1); });

function abrir(u) { execFile(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [u]); }
