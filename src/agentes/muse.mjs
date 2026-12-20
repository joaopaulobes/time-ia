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
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { extensaoDoTipo } from '../anexos.mjs';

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
  confirmaEnvio: 20000,   // quanto esperar a nossa mensagem aparecer na conversa
  midiaMin: 160,          // imagem menor que isso (px) é ícone/avatar, não mídia gerada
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
// Também junta as mídias da resposta (imagens geradas, vídeos, áudios, links de download).
export function lerResposta(sel, marca, minimo = 160) {
  const els = [...document.querySelectorAll(sel)];
  let i = -1;
  els.forEach((e, k) => { if (e.innerText.includes(marca)) i = k; });
  if (i < 0) return { achou: false, texto: '', midias: [] };
  const depois = els.slice(i + 1);
  const midias = [];
  const por = (src, tipo) => { if (src && !src.startsWith('data:image/svg') && !midias.some(m => m.src === src)) midias.push({ src, tipo }); };
  for (const e of depois) {
    for (const img of e.querySelectorAll('img')) if (Math.max(img.naturalWidth, img.width) >= minimo) por(img.currentSrc || img.src, 'imagem');
    for (const v of e.querySelectorAll('video')) por(v.currentSrc || v.src || v.querySelector('source')?.src, 'video');
    for (const a of e.querySelectorAll('audio')) por(a.currentSrc || a.src || a.querySelector('source')?.src, 'audio');
    for (const a of e.querySelectorAll('a[download]')) por(a.href, 'arquivo');
  }
  return { achou: true, texto: depois.map(e => e.innerText.trim()).filter(Boolean).join('\n\n'), midias };
}

const ler = (aba, marca) => aba.evaluate(lerResposta, SELETORES.mensagem, marca, AJUSTES.midiaMin);

async function enviar(aba, texto, marca, aoEnviar = () => {}) {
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
  aoEnviar(); // a partir daqui, nova tentativa confere a marca antes de reenviar (evita mensagem duplicada)
  const ate = Date.now() + AJUSTES.confirmaEnvio;
  while (Date.now() < ate) {
    await espera(500);
    if ((await ler(aba, marca)).achou) return;
  }
  throw new Error('a mensagem não apareceu na conversa do Muse');
}

async function esperarResposta(aba, marca, { aoEscrever, tempoMax, quietude }) {
  const inicio = Date.now();
  let ultimo = '', mudou = Date.now(), r = { texto: '', midias: [] };
  while (Date.now() - inicio < tempoMax) {
    await espera(800);
    r = await ler(aba, marca);
    // resposta só com imagem/vídeo também conta (antes ficava esperando texto até estourar o tempo)
    const atual = (r.texto || '') + r.midias.map(m => `\n[${m.tipo}] ${m.src}`).join('');
    if (atual !== ultimo) { ultimo = atual; mudou = Date.now(); if (r.texto) aoEscrever(r.texto); }
    else if (atual && Date.now() - mudou > quietude) return r;
  }
  if (ultimo) return r;
  throw Object.assign(new Error('o Muse não respondeu a tempo (veja se ele pediu aprovação na aba)'), { fatal: true });
}

export function perguntarAoMuse(prompt, { aoEscrever = () => {}, aoAgir = () => {}, tempoMax = 600000, quietude = 7000, pasta } = {}) {
  const tarefa = fila.then(() => executar(prompt, { aoEscrever, aoAgir, tempoMax, quietude, pasta }));
  fila = tarefa.catch(() => {});
  return tarefa;
}

async function executar(prompt, { aoEscrever, aoAgir, tempoMax, quietude, pasta }) {
  const marca = `#time-${Date.now().toString(36)}`;
  const texto = `${prompt}\n\n${marca}`;
  let enviado = false;
  for (let n = 1; ; n++) {
    try {
      const aba = await garantirAba(aoAgir);
      if (enviado && (await ler(aba, marca)).achou) aoAgir('mensagem já estava lá: retomando a resposta');
      else {
        if (enviado) aoAgir('a mensagem se perdeu: enviando de novo');
        await enviar(aba, texto, marca, () => { enviado = true; });
      }
      const r = await esperarResposta(aba, marca, { aoEscrever, tempoMax, quietude });
      if (!r.midias.length) return r.texto;
      const salvos = pasta ? await baixarMidias(aba, r.midias, pasta, aoAgir) : [];
      return juntarMidias(r.texto, r.midias, salvos);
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

// Baixa as mídias de dentro da aba (com o login do dono) e grava em <pasta>/midia.
async function baixarMidias(aba, midias, pasta, aoAgir) {
  const destino = join(pasta, 'midia');
  await mkdir(destino, { recursive: true });
  const salvos = [];
  for (const [i, m] of midias.entries()) {
    try {
      const r = await aba.evaluate(async src => {
        const resp = await fetch(src);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const b64 = await new Promise((ok, falha) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1] || ''); f.onerror = falha; f.readAsDataURL(blob); });
        return { tipo: blob.type, b64 };
      }, m.src);
      const ext = extensaoDoTipo(r.tipo) || ({ imagem: '.png', video: '.mp4', audio: '.mp3' }[m.tipo] || '.bin');
      const caminho = join(destino, `muse-${Date.now().toString(36)}-${i + 1}${ext}`);
      await writeFile(caminho, Buffer.from(r.b64, 'base64'));
      salvos[i] = caminho;
      aoAgir(`salvou ${m.tipo} › ${caminho.split(/[\\/]/).pop()}`);
    } catch (e) {
      aoAgir(`não consegui baixar ${m.tipo} (${String(e.message).slice(0, 60)}): fica o link`);
    }
  }
  return salvos;
}

// Texto final: a resposta do Muse + onde ficou cada mídia (arquivo no disco ou link).
export function juntarMidias(texto, midias, salvos = []) {
  const linhas = midias.map((m, i) => `- ${m.tipo}: ${salvos[i] || m.src}`);
  return `${texto || '(o Muse respondeu só com mídia)'}\n\n🎞️ Mídias geradas pelo Muse${salvos.some(Boolean) ? ' (salvas no disco)' : ''}:\n${linhas.join('\n')}`.trim();
}
