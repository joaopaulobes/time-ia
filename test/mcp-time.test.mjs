import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { ferramentasPara } from '../src/mcp-time.mjs';
import { argsMcpCodex } from '../src/agentes/gpt.mjs';
import { atenderFerramenta } from '../src/orquestra.mjs';

const MCP = fileURLToPath(new URL('../src/mcp-time.mjs', import.meta.url));

// Abre o MCP de verdade (stdio) e conversa com ele em JSON-RPC.
function abrirMcp(env) {
  const p = spawn(process.execPath, [MCP], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const espera = new Map();
  createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); espera.get(m.id)?.(m); });
  let id = 0;
  const pedir = (method, params) => new Promise(ok => { const i = ++id; espera.set(i, ok); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i, method, params }) + '\n'); });
  return { pedir, fechar: () => p.kill() };
}

test('quem pode chamar quem: sem loop na profundidade máxima', () => {
  assert.deepEqual(ferramentasPara('claude', 1), ['pedir_ao_gpt', 'perguntar_ao_muse', 'etapa', 'recados']);
  assert.deepEqual(ferramentasPara('gpt', 2), ['perguntar_ao_muse', 'perguntar_ao_claude', 'recados']);
  assert.deepEqual(ferramentasPara('claude', 3), ['recados']);
});

test('MCP time: handshake, lista por papel e chamada repassada ao servidor do time', async () => {
  const recebidos = [];
  const srv = createServer((req, res) => {
    let b = ''; req.on('data', d => b += d);
    req.on('end', () => { recebidos.push(JSON.parse(b)); res.end(JSON.stringify({ texto: 'Muse: use "time que discorda"' })); });
  }).listen(0);
  await new Promise(r => srv.once('listening', r));
  const mcp = abrirMcp({ TIME_EU: 'gpt', TIME_PROF: '2', TIME_URL: `http://127.0.0.1:${srv.address().port}` });
  try {
    const ini = await mcp.pedir('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.equal(ini.result.serverInfo.name, 'time');
    const lista = await mcp.pedir('tools/list', {});
    assert.deepEqual(lista.result.tools.map(t => t.name), ['perguntar_ao_muse', 'perguntar_ao_claude', 'recados']);
    const r = await mcp.pedir('tools/call', { name: 'perguntar_ao_muse', arguments: { pergunta: 'nome?' } });
    assert.equal(r.result.content[0].text, 'Muse: use "time que discorda"');
    assert.deepEqual(recebidos[0], { de: 'gpt', prof: 2, nome: 'perguntar_ao_muse', args: { pergunta: 'nome?' } });
    const negado = await mcp.pedir('tools/call', { name: 'pedir_ao_gpt', arguments: { tarefa: 'x' } });
    assert.equal(negado.result.isError, true);
  } finally { mcp.fechar(); srv.close(); }
});

test('servidores MCP viram -c em TOML para o Codex', () => {
  assert.deepEqual(argsMcpCodex({ time: { command: '/n', args: ['/m.mjs'], env: { TIME_EU: 'gpt' }, tool_timeout_sec: 1800 } }), [
    '-c', 'mcp_servers.time.command="/n"',
    '-c', 'mcp_servers.time.args=["/m.mjs"]',
    '-c', 'mcp_servers.time.env={TIME_EU="gpt"}',
    '-c', 'mcp_servers.time.tool_timeout_sec=1800',
  ]);
});

// atenderFerramenta só conhece a interface deps (as CLIs reais em produção).
const CFG = { tempoMaxDelegacao: 1000, agentes: { claude: { ativo: true }, gpt: { ativo: true, navegador: false }, muse: { ativo: true } } };
const deps = { chamadas: [],
  gpt: async (p, o) => { deps.chamadas.push(['gpt', p, o]); o.aoAgir('editou › a.js'); return 'feito'; },
  muse: async (p, o) => { deps.chamadas.push(['muse', p, o]); return 'ideia'; },
  claude: async (p, o) => { deps.chamadas.push(['claude', p, o]); return 'opinião'; },
};

test('pedir_ao_gpt com pode_editar roda em workspace-write na pasta do projeto, com o MCP time um nível abaixo', async () => {
  const ev = [];
  const sessao = { projeto: '/proj', pasta: '/sess', intervencoes: [] };
  const r = await atenderFerramenta({ de: 'claude', prof: 1, nome: 'pedir_ao_gpt', args: { tarefa: 'testes de X', pode_editar: true } }, { config: CFG, emitir: e => ev.push(e), sessao, url: 'http://u', deps });
  assert.equal(r.texto, 'feito');
  const [, prompt, o] = deps.chamadas.at(-1);
  assert.equal(o.sandbox, 'workspace-write');
  assert.equal(o.pasta, '/proj');
  assert.equal(o.mcp.time.env.TIME_PROF, '2');
  assert.equal(o.mcp.time.default_tools_approval_mode, 'approve'); // sem isso o codex exec recusa a ferramenta
  assert.match(prompt, /testes de X/);
  assert.deepEqual(ev.filter(e => e.tipo === 'mensagem').map(e => `${e.de}>${e.para}`), ['claude>gpt', 'gpt>claude']);
  assert.ok(ev.some(e => e.tipo === 'acao' && e.agente === 'gpt' && e.texto === 'editou › a.js'));
});

test('recado do dono chega grudado na resposta da próxima ferramenta', async () => {
  const sessao = { projeto: null, pasta: '/sess', intervencoes: ['use tom informal'] };
  const ev = [];
  const r = await atenderFerramenta({ de: 'claude', nome: 'perguntar_ao_muse', args: { pergunta: 'copy?' } }, { config: CFG, emitir: e => ev.push(e), sessao, url: 'u', deps });
  assert.match(r.texto, /^ideia\n\n📌 RECADO DO DONO[\s\S]*use tom informal/);
  assert.equal(sessao.intervencoes.length, 0);
  assert.ok(ev.some(e => e.tipo === 'fala' && e.texto === 'use tom informal'));
});

test('consulta ao Claude é só-leitura; IA desligada vira erro amigável', async () => {
  const sessao = { projeto: '/p', pasta: '/s', intervencoes: [] };
  await atenderFerramenta({ de: 'gpt', prof: 2, nome: 'perguntar_ao_claude', args: { pergunta: '?' } }, { config: CFG, emitir: () => {}, sessao, url: 'u', deps });
  const [, , o] = deps.chamadas.at(-1);
  assert.ok(o.proibidas.includes('Write') && o.proibidas.includes('Bash'));
  const off = { ...CFG, agentes: { ...CFG.agentes, muse: { ativo: false } } };
  const r = await atenderFerramenta({ de: 'claude', nome: 'perguntar_ao_muse', args: { pergunta: '?' } }, { config: off, emitir: () => {}, sessao, url: 'u', deps });
  assert.match(r.erro, /desligado/);
});

test('falha de um colega volta como erro para o maestro seguir em frente', async () => {
  const quebra = { ...deps, gpt: async () => { throw new Error('limite do plano'); } };
  const ev = [];
  const r = await atenderFerramenta({ de: 'claude', nome: 'pedir_ao_gpt', args: { tarefa: 'x' } }, { config: CFG, emitir: e => ev.push(e), sessao: { pasta: '/s', intervencoes: [] }, url: 'u', deps: quebra });
  assert.match(r.erro, /limite do plano.*Siga/);
  assert.ok(ev.some(e => e.tipo === 'erro' && e.agente === 'gpt'));
});
