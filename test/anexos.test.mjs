import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { salvarAnexos, nomeSeguro, lerDataUrl, textoDosAnexos, ehImagem, LIMITES } from '../src/anexos.mjs';
import { lerResposta, juntarMidias } from '../src/agentes/muse.mjs';
import { atenderFerramenta } from '../src/orquestra.mjs';
import { rodarMesa } from '../src/mesa.mjs';

const PNG = 'data:image/png;base64,' + Buffer.from('png-de-teste').toString('base64');

test('anexos do painel viram arquivos em <pasta>/anexos, com nome seguro', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'anexos-'));
  const caminhos = await salvarAnexos(pasta, [
    { nome: '../../etc/passwd', dados: 'data:text/plain;base64,' + Buffer.from('oi').toString('base64') },
    { nome: 'print da tela.png', dados: PNG },
    { nome: 'quebrado', dados: 'não é data url' },
  ]);
  assert.equal(caminhos.length, 2);
  assert.deepEqual((await readdir(join(pasta, 'anexos'))).sort(), ['01-passwd.txt', '02-print-da-tela.png']);
  assert.equal(await readFile(caminhos[1], 'utf8'), 'png-de-teste');
  assert.ok(caminhos.every(c => c.startsWith(join(pasta, 'anexos'))));
});

test('anexo grande demais é recusado com mensagem clara', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'anexos-'));
  const grande = 'data:image/png;base64,' + Buffer.alloc(LIMITES.bytes + 1).toString('base64');
  await assert.rejects(salvarAnexos(pasta, [{ nome: 'enorme.png', dados: grande }]), /passa de 20 MB/);
});

test('nome, tipo e texto dos anexos', () => {
  assert.equal(nomeSeguro('', 'image/jpeg', 3), '03-anexo-3.jpg');
  assert.equal(nomeSeguro('Relatório Final.PDF', 'application/pdf', 1), '01-Relatorio-Final.pdf');
  assert.equal(lerDataUrl(PNG).tipo, 'image/png');
  assert.ok(ehImagem('/x/01-a.JPG') && !ehImagem('/x/a.pdf'));
  assert.equal(textoDosAnexos([]), '');
  assert.match(textoDosAnexos(['/p/anexos/01-a.png']), /O dono anexou este arquivo[\s\S]*- \/p\/anexos\/01-a\.png/);
});

// DOM mínimo para rodar lerResposta fora do navegador
const el = (texto, filhos = {}) => ({ innerText: texto, querySelectorAll: s => filhos[s] || [] });

test('Muse: resposta só com imagem conta como resposta (antes estourava o tempo)', () => {
  const msgs = [
    el('pedido antigo'),
    el('faça uma imagem #time-abc'),
    el('', { img: [{ naturalWidth: 1024, width: 400, src: 'https://muse.ai/gerada.png' }, { naturalWidth: 32, width: 32, src: 'https://muse.ai/avatar.png' }] }),
    el('Pronto, aqui está o vídeo', { video: [{ currentSrc: 'blob:https://muse.ai/v1' }], 'a[download]': [{ href: 'https://muse.ai/arquivo.mp4' }] }),
  ];
  globalThis.document = { querySelectorAll: () => msgs };
  try {
    const r = lerResposta('x', '#time-abc');
    assert.equal(r.achou, true);
    assert.equal(r.texto, 'Pronto, aqui está o vídeo');
    assert.deepEqual(r.midias, [
      { src: 'https://muse.ai/gerada.png', tipo: 'imagem' },
      { src: 'blob:https://muse.ai/v1', tipo: 'video' },
      { src: 'https://muse.ai/arquivo.mp4', tipo: 'arquivo' },
    ]);
    assert.equal(lerResposta('x', '#time-outra').achou, false);
  } finally { delete globalThis.document; }
});

test('Muse: o texto final diz onde cada mídia ficou no disco', () => {
  const t = juntarMidias('', [{ src: 'https://a/1.png', tipo: 'imagem' }, { src: 'https://a/2.mp4', tipo: 'video' }], ['/s/midia/muse-1.png']);
  assert.match(t, /respondeu só com mídia/);
  assert.match(t, /salvas no disco/);
  assert.match(t, /- imagem: \/s\/midia\/muse-1\.png/);
  assert.match(t, /- video: https:\/\/a\/2\.mp4/);
});

const CONFIG = { agentes: { claude: { ativo: true }, gpt: { ativo: true }, muse: { ativo: true } } };

test('chamada entre IAs: falha rápida ganha nova tentativa e o Muse recebe a pasta da sessão', async () => {
  const eventos = [], pastas = [];
  let n = 0;
  const deps = { muse: async (_p, o) => { pastas.push(o.pasta); if (++n === 1) throw new Error('aba piscou'); return 'ideia boa'; } };
  const sessao = { pasta: '/s', projeto: null, intervencoes: [] };
  const r = await atenderFerramenta({ de: 'claude', nome: 'perguntar_ao_muse', args: { pergunta: 'nome?' } }, { config: CONFIG, emitir: e => eventos.push(e), sessao, url: 'http://x', deps });
  assert.equal(r.texto, 'ideia boa');
  assert.equal(n, 2);
  assert.deepEqual(pastas, ['/s', '/s']);
  assert.ok(eventos.some(e => e.tipo === 'acao' && /tentando de novo/.test(e.texto)));
  assert.ok(!eventos.some(e => e.tipo === 'erro'));
});

test('chamada entre IAs: falha que se repete vira erro explicado (sem laço infinito)', async () => {
  let n = 0;
  const deps = { gpt: async () => { n++; throw new Error('codex saiu com código 1'); } };
  const sessao = { pasta: '/s', projeto: null, intervencoes: [] };
  const r = await atenderFerramenta({ de: 'claude', nome: 'pedir_ao_gpt', args: { tarefa: 'revise' } }, { config: CONFIG, emitir: () => {}, sessao, url: 'http://x', deps });
  assert.equal(n, 2);
  assert.match(r.erro, /pedir_ao_gpt falhou: codex saiu com código 1/);
});

test('falha fatal (ex.: login do Muse) não é repetida', async () => {
  let n = 0;
  const deps = { muse: async () => { n++; throw Object.assign(new Error('login não feito'), { fatal: true }); } };
  const sessao = { pasta: '/s', projeto: null, intervencoes: [] };
  const r = await atenderFerramenta({ de: 'claude', nome: 'perguntar_ao_muse', args: { pergunta: 'x' } }, { config: CONFIG, emitir: () => {}, sessao, url: 'http://x', deps });
  assert.equal(n, 1);
  assert.match(r.erro, /login não feito/);
});

test('modo debater: com imagem anexada, o Claude ganha leitura e o GPT recebe a imagem', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'mesa-'));
  const opcoes = {};
  const falar = async (id, prompt, o) => {
    (opcoes[id] ||= []).push(o);
    if (id === 'claude' && prompt.includes('ENTREGA FINAL')) { await writeFile(join(pasta, 'entrega.md'), '# ok'); return 'gravei'; }
    if (id === 'gpt' && prompt.includes('REVIS')) return 'APROVADO';
    return 'contribuição';
  };
  const config = { ...CONFIG, coordenador: 'claude', revisor: 'gpt', rodadasDeDebate: 1, revisaoFinal: true, limiteContexto: 9000, limiteContextoMuse: 4000, ferramentasDeEntrega: ['Read', 'Write'],
    agentes: { claude: { ativo: true, nome: 'Claude', papel: 'c' }, gpt: { ativo: true, nome: 'GPT', papel: 'g' }, muse: { ativo: true, nome: 'Muse', papel: 'm' } } };
  await rodarMesa({ tarefa: 'analise o print', config, falar, emitir: () => {}, pasta, imagens: ['/p/anexos/01-print.png'] });
  assert.ok(opcoes.claude.every(o => o.ferramentas.includes('Read')));
  assert.ok(opcoes.claude.some(o => o.ferramentas.includes('Write')), 'a entrega mantém as ferramentas de escrita');
  assert.ok(opcoes.gpt.every(o => o.imagens[0] === '/p/anexos/01-print.png'));
  assert.ok(opcoes.muse.every(o => !o.imagens && !o.ferramentas));
});
