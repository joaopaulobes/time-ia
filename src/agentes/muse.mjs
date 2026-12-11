// Muse (Meta) não tem API nem CLI. Este conector usa o Chrome da própria pessoa,
// já logado no muse.ai, pela depuração remota que o Chrome 144+ liga em
// chrome://inspect/#remote-debugging. Ele digita a mensagem, espera a resposta
// parar de crescer e devolve o texto. Se a Meta mudar a tela, os seletores
// ficam todos em SELETORES, num lugar só.
//
// Redundância: se o Muse faltar, o conector vai buscá-lo.
//   Chrome fechado ou conexão caída → abre o Chrome no muse.ai e reconecta
//   aba do Muse fechada             → abre a aba de novo
//   página sem caixa de mensagem    → recarrega; se continuar, traz a aba para frente e espera o login
//   aba caiu no meio da resposta    → reabre e RETOMA a mesma resposta pela marca (não reenvia)
//   mensagem não chegou             → envia de novo
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

export const SELETORES = {
  url: 'https://muse.ai/',
  caixa: 'textarea',
  mensagem: '[class*="group/msg"]',
};

export const AJUSTES = {
  tentativas: 3,          // tentativas por mensagem
  esperaChrome: 40000,    // quanto esperar o Chrome abrir e aceitar conexão
  esperaPagina: 20000,    // quanto esperar a caixa de mensagem aparecer
  esperaLogin: 180000,    // quanto esperar a pessoa logar, se o Muse pedir
  confirmaEnvio: 8000,    // quanto esperar a nossa mensagem aparecer na conversa
};

const PASTAS_CHROME = {
  darwin: ['Library/Application Support/Google/Chrome'],
  linux: ['.config/google-chrome', '.config/chromium'],
  win32: ['AppData/Local/Google/Chrome/User Data'],
};

const espera = ms => new Promise(r => setTimeout(r, ms));

async function enderecoDoChrome() {
  if (process.env.CHROME_WS) return process.env.CHROME_WS;
  for (const p of PASTAS_CHROME[platform()] || []) {
    try {
      const [porta, caminho] = (await readFile(join(homedir(), p, 'DevToolsActivePort'), 'utf8')).trim().split('\n');
      return `ws://127.0.0.1:${porta}${caminho}`;
    } catch {}
  }
  throw new Error('Chrome sem depuração remota');
}

function abrirChrome(url) {
  const [cmd, args] = {
    darwin: ['open', ['-a', 'Google Chrome', url]],
    win32: ['cmd', ['/c', 'start', 'chrome', url]],
  }[platform()] || ['google-chrome', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

let navegador = null;
let fila = Promise.resolve(); // o Muse tem uma aba só: uma pergunta por vez

async function tentarConectar() {
  const b = await puppeteer.connect({ browserWSEndpoint: await enderecoDoChrome(), defaultViewport: null, protocolTimeout: 60000 });
  b.on('disconnected', () => { if (navegador === b) navegador = null; });
  return b;
}

async function conectar(avisar) {
  if (navegador?.connected) return navegador;
  try { return (navegador = await tentarConectar()); } catch {}
  avisar('Chrome fechado ou desconectado: abrindo o Chrome no Muse');
  abrirChrome(SELETORES.url);
  const ate = Date.now() + AJUSTES.esperaChrome;
  while (Date.now() < ate) {
    await espera(1500);
    try { return (navegador = await tentarConectar()); } catch {}
  }
  throw Object.assign(new Error('não consegui ligar ao Chrome: confira chrome://inspect/#remote-debugging'), { fatal: true });
}

const ehDoMuse = a => { try { return new URL(a.url()).hostname.endsWith('muse.ai'); } catch { return false; } };
const temCaixa = (aba, ms) => aba.waitForSelector(SELETORES.caixa, { timeout: ms }).then(() => true, () => false);

async function garantirAba(avisar, { esperarLogin = true } = {}) {
  const nav = await conectar(avisar);
  let aba = (await nav.pages()).find(ehDoMuse);
  if (!aba) {
    avisar('aba do Muse fechada: abrindo de novo');
    aba = await nav.newPage();
    await aba.goto(SELETORES.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  }
  if (await temCaixa(aba, AJUSTES.esperaPagina)) return aba;

  avisar('Muse sem caixa de mensagem: recarregando a página');
  await aba.goto(SELETORES.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
  if (await temCaixa(aba, AJUSTES.esperaPagina)) return aba;

  if (!esperarLogin) throw new Error('Muse aberto, mas sem a caixa de mensagem (login?)');
  avisar('o Muse parece deslogado: trouxe a aba para frente, faça o login');
  await aba.bringToFront().catch(() => {});
  if (await temCaixa(aba, AJUSTES.esperaLogin)) { avisar('login feito: seguindo'); return aba; }
  throw Object.assign(new Error('o Muse não ficou pronto (login não feito a tempo)'), { fatal: true });
}

// Roda no navegador: o texto que veio DEPOIS da nossa mensagem (achada pela marca única).
function lerResposta(sel, marca) {
  const els = [...document.querySelectorAll(sel)];
  let i = -1;
  els.forEach((e, k) => { if (e.innerText.includes(marca)) i = k; });
  if (i < 0) return { achou: false, texto: '' };
  return { achou: true, texto: els.slice(i + 1).map(e => e.innerText.trim()).filter(Boolean).join('\n\n') };
}

const ler = (aba, marca) => aba.evaluate(lerResposta, SELETORES.mensagem, marca);

async function enviar(aba, texto, marca) {
  await aba.evaluate((sel, valor) => {
    const t = document.querySelector(sel);
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    t.focus();
    set.call(t, valor);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }, SELETORES.caixa, texto);
  await espera(300);
  await aba.focus(SELETORES.caixa);
  await aba.keyboard.press('Enter');
  const ate = Date.now() + AJUSTES.confirmaEnvio;
  while (Date.now() < ate) {
    await espera(500);
    if ((await ler(aba, marca)).achou) return;
  }
  throw new Error('a mensagem não apareceu na conversa do Muse');
}

async function esperarResposta(aba, marca, { aoEscrever, tempoMax, quietude }) {
  const inicio = Date.now();
  let ultimo = '', mudou = Date.now();
  while (Date.now() - inicio < tempoMax) {
    await espera(800);
    const atual = (await ler(aba, marca)).texto || '';
    if (atual !== ultimo) { ultimo = atual; mudou = Date.now(); aoEscrever(atual); }
    else if (atual && Date.now() - mudou > quietude) return atual;
  }
  if (ultimo) return ultimo;
  throw Object.assign(new Error('o Muse não respondeu a tempo (veja se ele pediu aprovação na aba)'), { fatal: true });
}

export function perguntarAoMuse(prompt, { aoEscrever = () => {}, aoAgir = () => {}, tempoMax = 300000, quietude = 7000 } = {}) {
  const tarefa = fila.then(() => executar(prompt, { aoEscrever, aoAgir, tempoMax, quietude }));
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function executar(prompt, { aoEscrever, aoAgir, tempoMax, quietude }) {
  const marca = `#time-${Date.now().toString(36)}`;
  const texto = `${prompt}\n\n${marca}`;
  let enviado = false;
  for (let n = 1; ; n++) {
    try {
      const aba = await garantirAba(aoAgir);
      if (enviado && (await ler(aba, marca)).achou) aoAgir('mensagem já estava lá: retomando a resposta');
      else {
        if (enviado) aoAgir('a mensagem se perdeu: enviando de novo');
        await enviar(aba, texto, marca);
        enviado = true;
      }
      return await esperarResposta(aba, marca, { aoEscrever, tempoMax, quietude });
    } catch (e) {
      if (e.fatal || n >= AJUSTES.tentativas) throw e;
      aoAgir(`falha (${String(e.message).split('\n')[0].slice(0, 70)}): tentativa ${n + 1} de ${AJUSTES.tentativas}`);
      await espera(1500 * n);
    }
  }
}

// Usado pela verificação e pela mesa para trazer o Muse de volta.
export async function museDisponivel({ abrir = true, esperarLogin = false, avisar = () => {} } = {}) {
  try {
    if (!abrir && !navegador?.connected) await tentarConectar().then(b => (navegador = b));
    await garantirAba(avisar, { esperarLogin });
    return true;
  } catch { return false; }
}
