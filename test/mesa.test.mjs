import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extrairPedidos, semBlocoJson, montarAta, rodarMesa } from '../src/mesa.mjs';
import { lerEventoClaude } from '../src/agentes/claude.mjs';
import { lerEventoCodex } from '../src/agentes/gpt.mjs';

test('extrai os pedidos do bloco json do plano, ignorando ids desconhecidos', () => {
  const t = 'Plano:\n1. a\n```json\n{"gpt": "analise os números", "muse": "escreva a copy", "x": "?"}\n```';
  assert.deepEqual(extrairPedidos(t, ['gpt', 'muse']), { gpt: 'analise os números', muse: 'escreva a copy' });
});

test('usa o ÚLTIMO bloco json quando há mais de um', () => {
  const t = '```json\n{"gpt":"velho"}\n```\nrevisado:\n```json\n{"gpt":"novo"}\n```';
  assert.equal(extrairPedidos(t, ['gpt']).gpt, 'novo');
});

test('plano sem json válido devolve vazio (a mesa cai no pedido padrão)', () => {
  assert.deepEqual(extrairPedidos('só texto { quebrado', ['gpt']), {});
});

test('tira o bloco json do texto mostrado', () => {
  assert.equal(semBlocoJson('Plano.\n```json\n{"gpt":"a"}\n```'), 'Plano.');
});

test('a ata resume as falas antigas e mantém as duas últimas inteiras', () => {
  const longo = 'x'.repeat(5000);
  const ata = [1, 2, 3, 4].map(i => ({ de: 'gpt', fase: 'debate', texto: longo + i }));
  const r = montarAta(ata, { gpt: 'GPT' }, 12000);
  assert.ok(r.length <= 12000 + 1000);
  assert.ok(r.endsWith(longo + 4));
  assert.ok(r.includes(longo + 3));
  assert.ok(r.includes('[…]'));
});

test('lê o streaming real do claude -p (linhas gravadas de uma execução)', () => {
  assert.deepEqual(lerEventoClaude({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Claude no time.' } } }), { parcial: 'Claude no time.' });
  assert.deepEqual(lerEventoClaude({ type: 'result', subtype: 'success', is_error: false, result: 'Claude no time.' }), { final: 'Claude no time.', erro: null });
  assert.deepEqual(lerEventoClaude({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: '/a/b/entrega.md' } }] } }), { acao: 'Write entrega.md' });
  assert.equal(lerEventoClaude({ type: 'system', subtype: 'init' }), null);
  assert.deepEqual(lerEventoClaude({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'git log 2>/dev/null | head', description: 'Lê o histórico' } }] } }), { acao: 'Bash Lê o histórico' });
  assert.deepEqual(lerEventoClaude({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'frontend-design' } }] } }), { acao: 'skill › frontend-design' });
  assert.deepEqual(lerEventoClaude({ type: 'assistant', parent_tool_use_id: 'x', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/a/b.md' } }] } }), { acao: 'subagente › Read b.md' });
  assert.equal(lerEventoClaude({ type: 'stream_event', parent_tool_use_id: 'x', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'fala do subagente' } } }), null);
  assert.deepEqual(lerEventoClaude({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__time__pedir_ao_gpt', input: {} }] } }), { time: 'pedir_ao_gpt' });
});

test('lê os eventos JSONL do codex exec', () => {
  assert.deepEqual(lerEventoCodex({ type: 'item.completed', item: { type: 'agent_message', text: 'GPT no time.' } }), { texto: 'GPT no time.' });
  assert.deepEqual(lerEventoCodex({ type: 'item.started', item: { type: 'command_execution', command: 'ls' } }), { acao: '$ ls' });
  assert.deepEqual(lerEventoCodex({ type: 'turn.failed', error: { message: 'limite' } }), { erro: 'limite' });
});

const CONFIG = {
  coordenador: 'claude', revisor: 'gpt', rodadasDeDebate: 1, revisaoFinal: true,
  limiteContexto: 14000, limiteContextoMuse: 6000, ferramentasDeEntrega: ['Write'],
  agentes: {
    claude: { ativo: true, nome: 'Claude', papel: 'coordena' },
    gpt: { ativo: true, nome: 'GPT', papel: 'critica' },
    muse: { ativo: true, nome: 'Muse', papel: 'cria' },
  },
};

// Implementação real e determinística da porta `falar` (a mesa só conhece essa interface).
function timeRoteirizado({ revisao = 'APROVADO', museFalha = false } = {}) {
  const chamadas = [];
  const falar = async (id, prompt, o) => {
    chamadas.push({ id, prompt, ferramentas: o.ferramentas });
    o.aoEscrever('...');
    if (id === 'muse' && museFalha) throw new Error('aba fechada');
    if (id === 'claude' && prompt.includes('OBRIGATORIAMENTE')) return 'Plano.\n```json\n{"gpt":"números","muse":"copy"}\n```';
    if (id === 'claude' && prompt.includes('ENTREGA FINAL')) { await writeFile(join(o.pasta, 'entrega.md'), '# entrega'); return 'Gravei entrega.md'; }
    if (prompt.includes('Revise como')) return revisao;
    return `${id} falou`;
  };
  return { falar, chamadas };
}

test('mesa completa: plano → contribuições → debate → entrega → revisão aprovada', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const eventos = [];
  const { falar, chamadas } = timeRoteirizado();
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar, emitir: e => eventos.push(e), pasta });
  const fases = eventos.filter(e => e.tipo === 'fase').map(e => e.fase);
  assert.deepEqual(fases, ['plano', 'contribuicao', 'debate', 'entrega', 'revisao']);
  assert.match(chamadas.find(c => c.id === 'gpt').prompt, /O coordenador pediu a você: números/);
  assert.match(chamadas.find(c => c.id === 'muse').prompt, /O coordenador pediu a você: copy/);
  assert.equal(chamadas.filter(c => c.prompt.includes('Rodada de debate')).length, 3);
  assert.deepEqual(chamadas.find(c => c.prompt.includes('ENTREGA FINAL')).ferramentas, ['Write']);
  assert.ok(eventos.some(e => e.tipo === 'mensagem' && e.de === 'claude' && e.para === 'gpt'));
  assert.equal(eventos.at(-1).tipo, 'concluido');
  assert.match(await readFile(join(pasta, 'ata.md'), 'utf8'), /### Muse · debate/);
});

test('revisão AJUSTAR faz o coordenador corrigir a entrega', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const { falar, chamadas } = timeRoteirizado({ revisao: 'AJUSTAR\n1. falta preço' });
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar, emitir: () => {}, pasta });
  const ajuste = chamadas.at(-1);
  assert.equal(ajuste.id, 'claude');
  assert.match(ajuste.prompt, /falta preço/);
});

test('se o Muse cai, o time segue sem ele até o fim', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const eventos = [];
  const { falar, chamadas } = timeRoteirizado({ museFalha: true });
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar, emitir: e => eventos.push(e), pasta });
  assert.ok(eventos.some(e => e.tipo === 'erro' && e.agente === 'muse'));
  assert.equal(chamadas.filter(c => c.id === 'muse').length, 1);
  assert.equal(eventos.at(-1).tipo, 'concluido');
});

test('recado do dono no meio do trabalho entra na ata da fase seguinte', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const intervencoes = [];
  const { falar, chamadas } = timeRoteirizado();
  const f = async (id, p, o) => { if (p.includes('OBRIGATORIAMENTE')) intervencoes.push('use tom informal'); return falar(id, p, o); };
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar: f, emitir: () => {}, pasta, intervencoes });
  assert.match(chamadas.find(c => c.id === 'gpt').prompt, /Você · intervenção\nuse tom informal/);
});

test('redundância: o Muse cai na contribuição, é buscado e volta para o debate', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const eventos = [];
  let caiu = false;
  const { falar: base, chamadas } = timeRoteirizado();
  const falar = async (id, p, o) => {
    if (id === 'muse' && !caiu) { caiu = true; chamadas.push({ id, prompt: p }); throw new Error('aba fechada'); }
    return base(id, p, o);
  };
  const buscados = [];
  const reanimar = async (id, avisar) => { buscados.push(id); avisar('abrindo aba do Muse'); return true; };
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar, emitir: e => eventos.push(e), pasta, reanimar });
  assert.deepEqual(buscados, ['muse']);
  const i = eventos.findIndex(e => e.tipo === 'volta' && e.agente === 'muse');
  const debate = eventos.findIndex(e => e.tipo === 'fase' && e.fase === 'debate');
  assert.ok(i > 0 && i < debate, 'volta antes do debate começar');
  assert.ok(eventos.some(e => e.tipo === 'acao' && e.agente === 'muse' && e.texto === 'abrindo aba do Muse'));
  assert.ok(chamadas.some(c => c.id === 'muse' && c.prompt.includes('Rodada de debate')));
});

test('redundância: se a busca falha, tenta de novo a cada fase e o time termina sem ele', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const eventos = [];
  const { falar } = timeRoteirizado({ museFalha: true });
  let buscas = 0;
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar, emitir: e => eventos.push(e), pasta, reanimar: async () => { buscas++; return false; } });
  assert.equal(buscas, 3); // debate, entrega, revisão
  assert.ok(!eventos.some(e => e.tipo === 'volta'));
  assert.equal(eventos.at(-1).tipo, 'concluido');
});

test('redundância: o revisor caído é buscado antes da revisão final', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  let falhas = 0;
  const { falar: base, chamadas } = timeRoteirizado();
  const falar = async (id, p, o) => {
    if (id === 'gpt' && p.includes('Rodada de debate') && falhas++ === 0) throw new Error('limite');
    return base(id, p, o);
  };
  const reanimar = async id => id === 'gpt';
  await rodarMesa({ tarefa: 'Faça X', config: CONFIG, falar, emitir: () => {}, pasta, reanimar });
  assert.ok(chamadas.some(c => c.id === 'gpt' && c.prompt.includes('Revise como')));
});
