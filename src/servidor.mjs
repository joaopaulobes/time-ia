// Servidor local: entrega a tela, recebe tarefas e transmite tudo ao vivo (SSE).
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile, readdir, mkdir, appendFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { execFile } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rodarMesa } from './mesa.mjs';
import { rodarOrquestra, atenderFerramenta } from './orquestra.mjs';
import { falarClaude } from './agentes/claude.mjs';
import { falarGpt } from './agentes/gpt.mjs';
import { perguntarAoMuse, museDisponivel } from './agentes/muse.mjs';
import { ambienteDaConta, executar } from './agentes/processo.mjs';
import { salvarAnexos, textoDosAnexos, ehImagem } from './anexos.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const sh = executar;
const VERSAO = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;

export async function carregarConfig() {
  const base = JSON.parse(await readFile(join(RAIZ, 'time.config.json'), 'utf8'));
  const local = await readFile(join(RAIZ, 'time.config.local.json'), 'utf8').then(JSON.parse).catch(() => ({}));
  const agentes = { ...base.agentes };
  for (const [k, v] of Object.entries(local.agentes || {})) agentes[k] = { ...agentes[k], ...v };
  const c = { ...base, ...local, agentes };
  if (process.env.TIME_PORTA) c.porta = Number(process.env.TIME_PORTA);
  return c;
}

export const expandir = p => resolve(String(p).replace(/^~(?=$|[\\/])/, homedir()));

// as CLIs reais; a mesa e o maestro só conhecem esta interface
export const DEPS = {
  claude: (prompt, o) => falarClaude(prompt, o),
  gpt: (prompt, o) => falarGpt(prompt, o),
  muse: (prompt, o) => perguntarAoMuse(prompt, o),
};

async function listarProjetos(pasta) {
  try {
    const base = expandir(pasta);
    const itens = await Promise.all((await readdir(base, { withFileTypes: true }))
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .map(async d => ({ nome: d.name, caminho: join(base, d.name), m: (await stat(join(base, d.name))).mtimeMs })));
    return itens.sort((a, b) => b.m - a.m).slice(0, 60).map(({ nome, caminho }) => ({ nome, caminho }));
  } catch { return []; }
}

// Traz de volta quem caiu: o Muse é procurado (abre Chrome/aba se precisar);
// Claude e GPT ganham nova chance se a conta continua logada.
export async function reanimar(id, avisar) {
  if (id === 'muse') return museDisponivel({ abrir: true, esperarLogin: true, avisar });
  const s = await verificar({ muse: false });
  return !!s[id]?.ok;
}

export function falar(id, prompt, o) {
  if (id === 'claude') return falarClaude(prompt, o);
  if (id === 'gpt') return falarGpt(prompt, o);
  if (id === 'muse') return perguntarAoMuse(prompt, o);
  throw new Error(`agente desconhecido: ${id}`);
}

export async function verificar({ muse = true } = {}) {
  const r = {};
  try {
    const { stdout } = await sh('claude', ['auth', 'status', '--json'], { env: ambienteDaConta('ANTHROPIC_API_KEY') });
    const s = JSON.parse(stdout);
    r.claude = s.loggedIn ? { ok: true, info: `logado · plano ${s.subscriptionType || 'Claude'}` } : { ok: false, info: 'rode: claude /login' };
  } catch (e) { r.claude = { ok: false, info: e.code === 'ENOENT' ? 'instale: npm i -g @anthropic-ai/claude-code' : 'rode: claude /login' }; }
  try {
    const { stdout, stderr } = await sh('codex', ['login', 'status'], { env: ambienteDaConta('OPENAI_API_KEY') });
    const t = (stdout + stderr).trim();
    r.gpt = /logged in/i.test(t) && !/not logged/i.test(t) ? { ok: true, info: t.split('\n')[0] } : { ok: false, info: 'rode: codex login' };
  } catch (e) { r.gpt = { ok: false, info: e.code === 'ENOENT' ? 'instale: npm i -g @openai/codex' : 'rode: codex login' }; }
  r.muse = muse && await museDisponivel() ? { ok: true, info: 'aba muse.ai conectada' } : { ok: false, info: 'abra o Chrome e ligue chrome://inspect/#remote-debugging' };
  return r;
}

const slug = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tarefa';
const carimbo = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };

export async function iniciarServidor({ aoEvento = () => {}, porta } = {}) {
  const config = await carregarConfig();
  if (porta) config.porta = porta;
  const clientes = new Set();
  let sessao = null; // { eventos, intervencoes, rodando }
  let status = null;

  // ao subir, mostra o último trabalho salvo (a tela nunca abre vazia depois de um reinício)
  try {
    const base = join(RAIZ, config.pastaDeTrabalho);
    const ultima = (await readdir(base)).sort().pop();
    if (ultima) {
      const eventos = (await readFile(join(base, ultima, 'eventos.jsonl'), 'utf8')).trim().split('\n').map(l => JSON.parse(l));
      sessao = { eventos, intervencoes: [], rodando: false, pasta: join(base, ultima) };
    }
  } catch {}

  const emitir = ev => {
    ev.t = Date.now();
    sessao.eventos.push(ev);
    if (ev.tipo !== 'parcial') appendFile(join(sessao.pasta, 'eventos.jsonl'), JSON.stringify(ev) + '\n').catch(() => {});
    const linha = `data: ${JSON.stringify(ev)}\n\n`;
    for (const c of clientes) c.write(linha);
    aoEvento(ev);
  };

  let configDaSessao = config;
  const url = `http://127.0.0.1:${config.porta}`;

  async function comecar(tarefa, { modo, projeto, anexos = [] } = {}) {
    if (sessao?.rodando) throw new Error('O time ainda está trabalhando na tarefa anterior.');
    const atual = configDaSessao = { ...(await carregarConfig()), porta: config.porta };
    modo = modo === 'debater' ? 'debater' : modo === 'executar' ? 'executar' : atual.modoPadrao;
    if (projeto) {
      projeto = expandir(projeto);
      if (!(await stat(projeto).catch(() => null))?.isDirectory()) throw new Error(`pasta do projeto não existe: ${projeto}`);
    }
    const pasta = join(RAIZ, atual.pastaDeTrabalho, `${carimbo()}-${slug(tarefa)}`);
    await mkdir(pasta, { recursive: true });
    const arquivos = await salvarAnexos(pasta, anexos);
    tarefa += textoDosAnexos(arquivos);
    sessao = { eventos: [], intervencoes: [], rodando: true, pasta, projeto: projeto || null, modo, anexos: arquivos.length };
    for (const c of clientes) c.write(`data: ${JSON.stringify({ tipo: 'reset' })}\n\n`);
    const trabalho = modo === 'executar'
      ? rodarOrquestra({ tarefa, projeto: sessao.projeto, pastaSessao: pasta, config: atual, emitir, url, deps: DEPS })
      : rodarMesa({ tarefa, config: atual, falar, emitir, pasta, intervencoes: sessao.intervencoes, reanimar, imagens: arquivos.filter(ehImagem) });
    trabalho.catch(e => emitir({ tipo: 'falhou', texto: e.message })).finally(() => { sessao.rodando = false; });
  }

  // limite folgado: anexos chegam em base64 (até 10 arquivos de 20 MB)
  const corpo = req => new Promise(r => { let b = ''; req.on('data', d => { b += d; if (b.length > 300 * 1024 * 1024) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch { r({}); } }); });
  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(await readFile(join(RAIZ, 'public', 'index.html')));
      }
      if (req.method === 'GET' && url.pathname === '/eventos') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write(`data: ${JSON.stringify({ tipo: 'config', agentes: config.agentes, rodando: !!sessao?.rodando, modo: config.modoPadrao })}\n\n`);
        for (const ev of sessao?.eventos || []) if (ev.tipo !== 'parcial') res.write(`data: ${JSON.stringify(ev)}\n\n`);
        res.write(`data: ${JSON.stringify({ tipo: 'aovivo' })}\n\n`);
        clientes.add(res);
        const ping = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => { clientes.delete(res); clearInterval(ping); });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/quem') return json(res, 200, { app: 'time-ia', versao: VERSAO });
      if (req.method === 'GET' && url.pathname === '/status') {
        if (!status || url.searchParams.has('novo')) status = await verificar();
        return json(res, 200, status);
      }
      if (req.method === 'POST' && url.pathname === '/tarefa') {
        const { texto, modo, projeto, anexos } = await corpo(req);
        if (!texto?.trim()) return json(res, 400, { erro: 'tarefa vazia' });
        if (sessao?.rodando) {
          const extras = await salvarAnexos(sessao.pasta, anexos, (sessao.anexos || 0) + 1);
          sessao.anexos = (sessao.anexos || 0) + extras.length;
          sessao.intervencoes.push(texto.trim() + textoDosAnexos(extras));
          if (sessao.modo === 'executar') emitir({ tipo: 'recado', texto: texto.trim() });
          return json(res, 200, { ok: true, modo: 'intervencao' });
        }
        await comecar(texto.trim(), { modo, projeto, anexos });
        return json(res, 200, { ok: true, modo: 'tarefa' });
      }
      if (req.method === 'POST' && url.pathname === '/interno/ferramenta') {
        // chamadas do MCP "time": uma IA pedindo ajuda a outra
        const pedido = await corpo(req);
        if (!sessao?.rodando) return json(res, 200, { erro: 'nenhum trabalho em andamento' });
        return json(res, 200, await atenderFerramenta(pedido, { config: configDaSessao, emitir, sessao, url: `http://127.0.0.1:${config.porta}`, deps: DEPS }));
      }
      if (req.method === 'GET' && url.pathname === '/projetos') {
        return json(res, 200, { padrao: config.modoPadrao, projetos: await listarProjetos(config.pastaDeProjetos) });
      }
      if (req.method === 'POST' && url.pathname === '/abrir' && sessao?.pasta) {
        execFile(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [sessao.pasta]);
        return json(res, 200, { ok: true });
      }
      json(res, 404, { erro: 'não encontrado' });
    } catch (e) { json(res, 500, { erro: e.message }); }
  });

  servidor.requestTimeout = 0; // delegar ao GPT pode levar muitos minutos
  servidor.headersTimeout = 0;
  await new Promise((ok, falha) => { servidor.once('error', falha); servidor.listen(config.porta, '127.0.0.1', ok); });
  return { url, comecar, config, fechar: () => new Promise(r => { for (const c of clientes) c.end(); servidor.closeAllConnections?.(); servidor.close(r); }) };
}
