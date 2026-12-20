// Modo EXECUTAR: o Claude conduz o trabalho com o Claude Code completo do dono
// (skills, subagentes, terminal, navegador) e chama GPT e Muse pelo MCP "time".
// O GPT, quando chamado, também tem o MCP "time" e pode consultar Muse e Claude.
// Toda chamada entre IAs passa por atenderFerramenta(), que mostra tudo na tela.
import { access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from './prompts.mjs';

const MCP = join(dirname(fileURLToPath(import.meta.url)), 'mcp-time.mjs');
const NOMES = { claude: 'Claude', gpt: 'GPT', muse: 'Muse' };

export const mcpTime = (eu, prof, url) => ({
  command: process.execPath, args: [MCP], env: { TIME_EU: eu, TIME_PROF: String(prof), TIME_URL: url },
});

const resumo = t => String(t).replace(/\s+/g, ' ').trim().slice(0, 140);

export async function rodarOrquestra({ tarefa, projeto, pastaSessao, config, emitir, url, deps }) {
  const time = Object.entries(config.agentes).filter(([, a]) => a.ativo).map(([id, a]) => ({ id, ...a }));
  emitir({ tipo: 'sessao', modo: 'executar', tarefa, projeto, pasta: pastaSessao, agentes: time.map(({ id, nome, papel }) => ({ id, nome, papel })) });
  emitir({ tipo: 'fase', fase: 'entender' });
  emitir({ tipo: 'inicio', agente: 'claude', fase: 'maestro' });
  const t0 = Date.now();
  let segmento = '', corte = 0;
  const c = config.agentes.claude;
  const texto = await deps.claude(P.tarefaOrquestra(tarefa), {
    completo: true,
    pasta: projeto || pastaSessao,
    pastasExtras: projeto ? [pastaSessao] : [],
    mcpConfig: JSON.stringify({ mcpServers: { time: mcpTime('claude', 1, url) } }),
    liberadas: config.ferramentasLiberadas,
    permissao: config.permissaoClaude,
    sistemaExtra: P.sistemaOrquestra({ time, pastaSessao, projeto }),
    tempoMax: config.tempoMaxExecucao,
    modelo: c.modelo,
    aoEscrever: t => { segmento = t.slice(corte); emitir({ tipo: 'parcial', agente: 'claude', fase: 'maestro', texto: segmento }); },
    aoAgir: t => emitir({ tipo: 'acao', agente: 'claude', fase: 'maestro', texto: t }),
    // ao chamar um colega, fecha o trecho de fala atual (a conversa fica em blocos legíveis)
    aoTime: () => {
      if (segmento.trim()) emitir({ tipo: 'segmento', agente: 'claude', fase: 'maestro', texto: segmento.trim() });
      corte += segmento.length; segmento = '';
    },
  });
  emitir({ tipo: 'fim', agente: 'claude', fase: 'maestro', texto, ms: Date.now() - t0 });
  const arquivo = join(pastaSessao, 'entrega.md');
  const temArquivo = await access(arquivo).then(() => true, () => false);
  emitir({ tipo: 'concluido', pasta: pastaSessao, arquivo: temArquivo ? arquivo : pastaSessao, projeto });
  return { texto, arquivo };
}

export async function atenderFerramenta({ de, prof = 1, nome, args = {} }, { config, emitir, sessao, url, deps }) {
  const dir = sessao.projeto || sessao.pasta;
  const ativo = id => config.agentes[id]?.ativo;
  const recados = () => {
    if (!sessao.intervencoes.length) return '';
    const r = sessao.intervencoes.splice(0);
    for (const t of r) emitir({ tipo: 'fala', agente: 'voce', fase: 'recado', texto: t });
    return `\n\n📌 RECADO DO DONO (leve em conta agora):\n${r.map(t => `- ${t}`).join('\n')}`;
  };
  // Uma falha logo no começo (CLI que não subiu, aba que piscou) ganha mais uma chance
  // sozinha; falha depois de muito trabalho não se repete (poderia duplicar edições).
  const vez = async (agente, chave, fase, fn) => {
    for (let tentativa = 1; ; tentativa++) {
      const t0 = Date.now();
      emitir({ tipo: 'inicio', agente, chave, fase });
      try {
        const texto = await fn({
          aoEscrever: t => emitir({ tipo: 'parcial', agente, chave, fase, texto: t }),
          aoAgir: t => emitir({ tipo: 'acao', agente, chave, fase, texto: t }),
        });
        if (!texto) throw new Error('resposta vazia');
        emitir({ tipo: 'fim', agente, chave, fase, texto, ms: Date.now() - t0 });
        return texto;
      } catch (e) {
        const rapida = Date.now() - t0 < (config.janelaDeNovaTentativa ?? 90000);
        if (tentativa < 2 && rapida && !e.fatal) {
          emitir({ tipo: 'acao', agente, chave, fase, texto: `falhou (${String(e.message).split('\n')[0].slice(0, 70)}): tentando de novo` });
          continue;
        }
        emitir({ tipo: 'erro', agente, chave, fase, texto: e.message });
        throw e;
      }
    }
  };

  try {
    switch (nome) {
      case 'etapa':
        emitir({ tipo: 'fase', fase: args.nome, resumo: args.resumo });
        return { texto: `Etapa "${args.nome}" registrada.${recados()}` };

      case 'recados':
        return { texto: recados().trim() || 'Nenhum recado novo do dono.' };

      case 'pedir_ao_gpt': {
        if (!ativo('gpt')) return { erro: 'O GPT está desligado neste time. Siga sem ele.' };
        const editar = !!args.pode_editar;
        emitir({ tipo: 'mensagem', de, para: 'gpt', texto: resumo(args.tarefa) });
        const g = config.agentes.gpt;
        // approve: no `codex exec` não há humano para aprovar; sem isso o Codex recusa as ferramentas
        const mcp = { time: { ...mcpTime('gpt', prof + 1, url), tool_timeout_sec: 1800, default_tools_approval_mode: 'approve' } };
        if (g.navegador) mcp.navegador = { ...comandoNpx(['-y', 'chrome-devtools-mcp@latest', '--isolated']), startup_timeout_sec: 90, default_tools_approval_mode: 'approve' };
        const texto = await vez('gpt', 'gpt', editar ? 'executar' : 'consultar', o => deps.gpt(P.pedidoAoGpt(NOMES[de], args.tarefa, dir), {
          ...o, pasta: dir, sandbox: editar ? 'workspace-write' : 'read-only', rede: true, mcp, modelo: g.modelo, tempoMax: config.tempoMaxDelegacao,
        }));
        emitir({ tipo: 'mensagem', de: 'gpt', para: de, texto: editar ? 'entregou o trabalho' : 'respondeu' });
        return { texto: texto + recados() };
      }

      case 'perguntar_ao_muse': {
        if (!ativo('muse')) return { erro: 'O Muse está desligado neste time. Siga sem ele.' };
        emitir({ tipo: 'mensagem', de, para: 'muse', texto: resumo(args.pergunta) });
        // pasta: imagens e vídeos que o Muse gerar são baixados para <sessão>/midia
        const texto = await vez('muse', 'muse', 'consultar', o => deps.muse(P.perguntaAoMuse(NOMES[de], args.pergunta), { ...o, pasta: sessao.pasta }));
        emitir({ tipo: 'mensagem', de: 'muse', para: de, texto: 'respondeu' });
        return { texto: texto + recados() };
      }

      case 'perguntar_ao_claude': {
        emitir({ tipo: 'mensagem', de, para: 'claude', texto: resumo(args.pergunta) });
        const texto = await vez('claude', 'claude:consulta', 'consultar', o => deps.claude(P.perguntaAoClaude(NOMES[de], args.pergunta), {
          ...o, completo: true, pasta: dir, permissao: 'default', liberadas: ['Read', 'Glob', 'Grep', 'Skill'],
          proibidas: ['Write', 'Edit', 'NotebookEdit', 'Bash'], modelo: config.agentes.claude.modelo, tempoMax: config.tempoMaxDelegacao,
        }));
        emitir({ tipo: 'mensagem', de: 'claude', para: de, texto: 'respondeu' });
        return { texto: texto + recados() };
      }
    }
    return { erro: `ferramenta desconhecida: ${nome}` };
  } catch (e) {
    return { erro: `${nome} falhou: ${e.message}. Siga sem essa ajuda ou tente de novo com um pedido menor.` };
  }
}

// `npx` é um atalho .cmd no Windows: lá o MCP precisa subir via `cmd /c npx`.
export function comandoNpx(args, plataforma = process.platform) {
  return plataforma === 'win32' ? { command: 'cmd', args: ['/c', 'npx', ...args] } : { command: 'npx', args };
}
