// A mesa: o protocolo de trabalho em equipe.
// plano (coordenador) → contribuições (em paralelo) → debate (todos se questionam)
// → entrega (coordenador grava arquivos) → revisão (revisor aprova ou pede ajuste).
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as P from './prompts.mjs';

export const FASES = ['plano', 'contribuicao', 'debate', 'entrega', 'revisao'];

export function extrairPedidos(texto, ids) {
  const blocos = [...String(texto).matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map(m => m[1]);
  const solto = String(texto).match(/\{[^{}]*\}\s*$/);
  for (const bruto of [...blocos.reverse(), solto?.[0]].filter(Boolean)) {
    try {
      const obj = JSON.parse(bruto);
      const pedidos = {};
      for (const id of ids) if (typeof obj[id] === 'string' && obj[id].trim()) pedidos[id] = obj[id].trim();
      if (Object.keys(pedidos).length) return pedidos;
    } catch {}
  }
  return {};
}

export const semBlocoJson = t => String(t).replace(/```json[\s\S]*?```/g, '').trim();

export function montarAta(ata, nomes, limite = 14000) {
  const bloco = (e, curto) => `### ${nomes[e.de] || e.de} · ${e.fase}\n${curto && e.texto.length > 700 ? e.texto.slice(0, 700) + ' […]' : e.texto}`;
  let partes = ata.map(e => bloco(e, false));
  // passou do limite: resume as falas mais antigas primeiro, mantendo as recentes inteiras
  for (let i = 0; partes.join('\n\n').length > limite && i < ata.length - 2; i++) partes[i] = bloco(ata[i], true);
  return partes.join('\n\n');
}

export async function rodarMesa({ tarefa, config, falar, emitir, pasta, intervencoes = [], reanimar = async () => false, imagens = [] }) {
  const agentes = Object.entries(config.agentes).filter(([, a]) => a.ativo).map(([id, a]) => ({ id, ...a }));
  const nomes = Object.fromEntries([['voce', 'Você'], ...agentes.map(a => [a.id, a.nome])]);
  const coord = agentes.find(a => a.id === config.coordenador) || agentes[0];
  const revisor = agentes.find(a => a.id === config.revisor && a.id !== coord.id);
  const fora = new Set();
  // anexos de imagem: o Claude ganha a ferramenta de leitura, o GPT recebe as imagens direto
  const verAnexos = (a, opcoes) => !imagens.length ? {}
    : a.id === 'claude' ? { ferramentas: [...new Set(['Read', ...(opcoes.ferramentas || [])])] }
    : a.id === 'gpt' ? { imagens } : {};
  const ata = [];
  const presentes = () => agentes.filter(a => !fora.has(a.id));

  const absorverIntervencoes = () => {
    while (intervencoes.length) {
      const texto = intervencoes.shift();
      ata.push({ de: 'voce', fase: 'intervenção', texto });
      emitir({ tipo: 'fala', agente: 'voce', fase: 'intervenção', texto });
    }
  };
  const textoAta = (a) => montarAta(ata, nomes, a?.id === 'muse' ? config.limiteContextoMuse : config.limiteContexto);

  async function vez(a, fase, prompt, opcoes = {}) {
    const t0 = Date.now();
    emitir({ tipo: 'inicio', agente: a.id, fase });
    try {
      const texto = await falar(a.id, prompt, {
        pasta, modelo: a.modelo, ...opcoes, ...verAnexos(a, opcoes),
        aoEscrever: t => emitir({ tipo: 'parcial', agente: a.id, fase, texto: t }),
        aoAgir: t => emitir({ tipo: 'acao', agente: a.id, fase, texto: t }),
      });
      if (!texto) throw new Error('resposta vazia');
      ata.push({ de: a.id, fase, texto: semBlocoJson(texto) });
      emitir({ tipo: 'fim', agente: a.id, fase, texto: semBlocoJson(texto), ms: Date.now() - t0 });
      return texto;
    } catch (e) {
      emitir({ tipo: 'erro', agente: a.id, fase, texto: e.message });
      if (a.id !== coord.id) fora.add(a.id);
      return null;
    }
  }
  // Redundância: quem caiu numa fase é procurado de novo no começo da próxima.
  const buscarAusentes = async () => {
    for (const id of [...fora]) {
      const a = agentes.find(x => x.id === id);
      emitir({ tipo: 'acao', agente: id, fase: 'reconexão', texto: `procurando ${a.nome} para voltar ao time` });
      const voltou = await reanimar(id, t => emitir({ tipo: 'acao', agente: id, fase: 'reconexão', texto: t })).catch(() => false);
      if (voltou) { fora.delete(id); emitir({ tipo: 'volta', agente: id }); }
    }
  };
  const fase = async f => { absorverIntervencoes(); await buscarAusentes(); emitir({ tipo: 'fase', fase: f }); };

  emitir({ tipo: 'sessao', tarefa, pasta, agentes: agentes.map(({ id, nome, papel }) => ({ id, nome, papel })) });
  ata.push({ de: 'voce', fase: 'tarefa', texto: tarefa });

  // 1. plano
  await fase('plano');
  const textoPlano = await vez(coord, 'plano', P.plano(coord, agentes, tarefa, ''));
  if (!textoPlano) throw new Error(`${coord.nome} não conseguiu montar o plano.`);
  const outros = presentes().filter(a => a.id !== coord.id);
  const pedidos = extrairPedidos(textoPlano, outros.map(a => a.id));
  for (const a of outros) {
    pedidos[a.id] ||= 'Contribua com a sua especialidade para a tarefa, seguindo o plano.';
    emitir({ tipo: 'mensagem', de: coord.id, para: a.id, texto: pedidos[a.id] });
  }

  // 2. contribuições em paralelo
  await fase('contribuicao');
  await Promise.all(outros.map(a => vez(a, 'contribuicao', P.contribuicao(a, agentes, tarefa, textoAta(a), pedidos[a.id]))
    .then(t => t && emitir({ tipo: 'mensagem', de: a.id, para: coord.id, texto: 'contribuição' }))));

  // 3. debate: todos leem todos e se questionam
  for (let r = 1; r <= config.rodadasDeDebate; r++) {
    await fase('debate');
    const ataDaRodada = Object.fromEntries(presentes().map(a => [a.id, textoAta(a)]));
    await Promise.all(presentes().map(a => vez(a, 'debate', P.debate(a, agentes, tarefa, ataDaRodada[a.id], r))
      .then(t => {
        if (!t) return;
        const alvo = presentes().find(b => b.id !== a.id && t.includes(b.nome));
        if (alvo) emitir({ tipo: 'mensagem', de: a.id, para: alvo.id, texto: 'questionou' });
      })));
  }

  // 4. entrega
  await fase('entrega');
  const resumo = await vez(coord, 'entrega', P.entrega(coord, agentes, tarefa, textoAta(coord)), { ferramentas: config.ferramentasDeEntrega });
  if (!resumo) throw new Error(`${coord.nome} não conseguiu fechar a entrega.`);
  const arquivo = join(pasta, 'entrega.md');

  // 5. revisão final por outra IA
  if (config.revisaoFinal && revisor && (!fora.has(revisor.id) || (await buscarAusentes(), !fora.has(revisor.id)))) {
    await fase('revisao');
    const doc = await readFile(arquivo, 'utf8').catch(() => resumo);
    emitir({ tipo: 'mensagem', de: coord.id, para: revisor.id, texto: 'revisar entrega' });
    const critica = await vez(revisor, 'revisao', P.revisao(revisor, agentes, tarefa, doc.slice(0, config.limiteContexto)));
    if (critica && /^\W*AJUSTAR/i.test(critica)) {
      emitir({ tipo: 'mensagem', de: revisor.id, para: coord.id, texto: 'pediu ajustes' });
      await vez(coord, 'revisao', P.ajuste(coord, agentes, tarefa, textoAta(coord), critica), { ferramentas: config.ferramentasDeEntrega });
    }
  }

  absorverIntervencoes();
  await writeFile(join(pasta, 'ata.md'), `# ${tarefa.split('\n')[0].slice(0, 120)}\n\n${montarAta(ata, nomes, Infinity)}\n`);
  emitir({ tipo: 'concluido', pasta, arquivo });
  return { pasta, arquivo, ata };
}
