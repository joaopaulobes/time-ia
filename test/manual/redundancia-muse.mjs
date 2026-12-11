import puppeteer from 'puppeteer-core';
import { readFile } from 'node:fs/promises';
import { perguntarAoMuse } from '../../src/agentes/muse.mjs';
const modo = process.argv[2];
const [porta, cam] = (await readFile(process.env.HOME + '/Library/Application Support/Google/Chrome/DevToolsActivePort', 'utf8')).trim().split('\n');
const b = await puppeteer.connect({ browserWSEndpoint: `ws://127.0.0.1:${porta}${cam}`, defaultViewport: null });
const fechar = async () => { for (const p of await b.pages()) if (p.url().includes('muse.ai')) { await p.close(); console.log('>> aba do Muse FECHADA'); } };
if (modo === 'antes') await fechar();
let fechou = false;
const t0 = Date.now();
const r = await perguntarAoMuse(`[Time de IA · teste de redundância ${modo}] Responda em 2 frases curtas: o que um time de IAs ganha quando um integrante discorda?`, {
  aoAgir: s => console.log(`   [${((Date.now()-t0)/1000).toFixed(1)}s] ${s}`),
  aoEscrever: t => { if (modo === 'durante' && !fechou) { fechou = true; console.log(`   [${((Date.now()-t0)/1000).toFixed(1)}s] Muse começou a escrever (${t.length} car.)`); fechar(); } },
});
console.log(`RESPOSTA em ${((Date.now()-t0)/1000).toFixed(1)}s:`, JSON.stringify(r));
const abas = (await b.pages()).filter(p => p.url().includes('muse.ai')).length;
console.log('abas do Muse agora:', abas);
process.exit(0);
