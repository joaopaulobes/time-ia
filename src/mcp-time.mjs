#!/usr/bin/env node
// MCP "time": o canal pelo qual uma IA chama a outra no meio do trabalho.
// Roda dentro do Claude Code e do Codex (stdio) e só repassa cada chamada ao
// servidor local do time, que é quem fala com as IAs (uma fila só para o Muse,
// tudo aparecendo na tela).
import { createInterface } from 'node:readline';
import { request } from 'node:http';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EU = process.env.TIME_EU || 'claude';
const PROF = Number(process.env.TIME_PROF || 1);
const URL_TIME = process.env.TIME_URL || 'http://127.0.0.1:4747';

export const DEFINICOES = {
  pedir_ao_gpt: {
    description: 'Delega trabalho ao GPT (Codex CLI, conta ChatGPT do dono). Ele roda NA PASTA DO PROJETO: lê arquivos, roda comandos e, com pode_editar=true, edita arquivos. Use para segunda opinião técnica, revisão crítica exigente e tarefas paralelas bem delimitadas (ex.: "escreva os testes de X" enquanto você faz Y). Ele NÃO vê a sua conversa: mande objetivo, contexto, arquivos envolvidos e o critério de pronto. Pode levar minutos.',
    inputSchema: { type: 'object', properties: {
      tarefa: { type: 'string', description: 'pedido completo e autossuficiente' },
      pode_editar: { type: 'boolean', description: 'true para ele poder alterar arquivos do projeto', default: false },
    }, required: ['tarefa'] },
  },
  perguntar_ao_muse: {
    description: 'Pergunta ao Muse (IA da Meta, conta do dono, pelo navegador dele). É o criativo do time e conhece o contexto pessoal e de negócio do dono: marca, Instagram, e-mails, preferências. Use para copy, ideias, tom de voz, nomes, ângulos de conteúdo e "o que o dono acharia disso". Também pode gerar imagens e vídeos: o time baixa os arquivos para a pasta do trabalho (subpasta midia) e os caminhos voltam no fim da resposta. Texto leva ~20 s; mídia, alguns minutos. Ele NÃO vê a sua conversa: mande o contexto.',
    inputSchema: { type: 'object', properties: { pergunta: { type: 'string' } }, required: ['pergunta'] },
  },
  perguntar_ao_claude: {
    description: 'Consulta o Claude (Claude Code do dono, com as skills dele) para uma opinião, revisão ou explicação. Ele lê o projeto mas não edita. Ele NÃO vê a sua conversa: mande o contexto.',
    inputSchema: { type: 'object', properties: { pergunta: { type: 'string' } }, required: ['pergunta'] },
  },
  etapa: {
    description: 'Avisa a tela do dono em que etapa o time está. Chame ao mudar de etapa.',
    inputSchema: { type: 'object', properties: {
      nome: { type: 'string', enum: ['entender', 'consultar', 'executar', 'verificar', 'entregar'] },
      resumo: { type: 'string', description: 'uma frase sobre o que vai acontecer agora' },
    }, required: ['nome'] },
  },
  recados: {
    description: 'Lê recados que o dono mandou pela tela durante o trabalho. Recados também chegam sozinhos no fim da resposta de qualquer ferramenta do time.',
    inputSchema: { type: 'object', properties: {} },
  },
};

// Quem pode chamar o quê. Na profundidade máxima ninguém chama ninguém (sem loops).
export function ferramentasPara(eu, prof) {
  if (prof >= 3) return ['recados'];
  if (eu === 'claude') return ['pedir_ao_gpt', 'perguntar_ao_muse', 'etapa', 'recados'];
  if (eu === 'gpt') return ['perguntar_ao_muse', 'perguntar_ao_claude', 'recados'];
  return ['recados'];
}

function chamarTime(nome, args) {
  const corpo = JSON.stringify({ de: EU, prof: PROF, nome, args });
  return new Promise((ok, falha) => {
    const u = new URL('/interno/ferramenta', URL_TIME);
    const req = request(u, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(corpo) } }, res => {
      let b = ''; res.on('data', d => b += d); res.on('end', () => { try { ok(JSON.parse(b)); } catch { falha(new Error(b.slice(0, 200))); } });
    });
    req.on('error', falha);
    req.setTimeout(0);
    req.end(corpo);
  });
}

const escrever = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');

async function tratar(m) {
  const lista = ferramentasPara(EU, PROF);
  if (m.method === 'initialize')
    return escrever({ id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'time', version: '0.2.0' } } });
  if (m.method === 'tools/list')
    return escrever({ id: m.id, result: { tools: lista.map(n => ({ name: n, ...DEFINICOES[n] })) } });
  if (m.method === 'tools/call') {
    const { name, arguments: args = {} } = m.params || {};
    if (!lista.includes(name)) return escrever({ id: m.id, result: { content: [{ type: 'text', text: `Ferramenta ${name} indisponível aqui.` }], isError: true } });
    try {
      const r = await chamarTime(name, args);
      return escrever({ id: m.id, result: { content: [{ type: 'text', text: r.texto || r.erro || '(sem resposta)' }], isError: !!r.erro } });
    } catch (e) {
      return escrever({ id: m.id, result: { content: [{ type: 'text', text: `O servidor do time não respondeu: ${e.message}` }], isError: true } });
    }
  }
  if (m.method === 'ping') return escrever({ id: m.id, result: {} });
  if (m.id !== undefined) escrever({ id: m.id, error: { code: -32601, message: `método desconhecido: ${m.method}` } });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  createInterface({ input: process.stdin }).on('line', l => {
    let m; try { m = JSON.parse(l); } catch { return; }
    tratar(m).catch(() => {});
  });
}
