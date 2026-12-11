// Claude pelo Claude Code oficial (`claude -p`), logado na assinatura da pessoa.
// Sem ANTHROPIC_API_KEY no ambiente: com ela, o uso iria para a API paga.
//
// Dois jeitos de rodar:
//   enxuto   (debate): sem ferramentas, sem hooks, sem MCPs — rápido e barato
//   completo (executar): o Claude Code da pessoa inteiro — skills, CLAUDE.md, MCPs
//            (chrome-meu, chrome-devtools…), subagentes, terminal — mais o MCP `time`
import { rodarCli, ambienteDaConta } from './processo.mjs';

const nomeCurto = n => n.replace(/^mcp__chrome-(meu|devtools)__/, 'navegador › ').replace(/^mcp__([^_]+)__/, '$1 › ');

export function lerEventoClaude(e) {
  const sub = !!e.parent_tool_use_id; // fala de subagente: não mistura no texto do Claude
  if (e.type === 'stream_event' && !sub && e.event?.type === 'content_block_delta' && e.event.delta?.type === 'text_delta')
    return { parcial: e.event.delta.text };
  if (e.type === 'assistant')
    for (const b of e.message?.content || [])
      if (b.type === 'tool_use') {
        if (b.name.startsWith('mcp__time__')) return { time: b.name.slice(11) }; // a tela mostra pelo servidor
        const desc = b.name === 'Skill' ? `skill › ${b.input?.skill || b.input?.command || ''}`
          : b.name === 'Agent' || b.name === 'Task' ? `subagente › ${b.input?.description || ''}`
          : `${nomeCurto(b.name)} ${resumoEntrada(b.input)}`;
        return { acao: (sub ? 'subagente › ' : '') + desc.trim() };
      }
  if (e.type === 'result') return { final: e.result ?? '', erro: e.is_error ? (e.result || e.subtype) : null };
  return null;
}

export function resumoEntrada(i = {}) {
  const arq = i.file_path || i.path || i.notebook_path;
  if (arq) return String(arq).split('/').pop();
  if (i.command) return String(i.description || i.command).replace(/\s+/g, ' ').slice(0, 80);
  return String(i.query || i.url || i.pattern || i.skill || '').replace(/\s+/g, ' ').slice(0, 80);
}

export async function falarClaude(prompt, {
  pasta, ferramentas = [], modelo, completo = false, mcpConfig, liberadas = [], proibidas = [], permissao = 'acceptEdits',
  sistemaExtra, pastasExtras = [], tempoMax, aoEscrever = () => {}, aoAgir = () => {}, aoTime = () => {},
}) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--no-session-persistence'];
  if (completo) {
    args.push('--setting-sources', 'user,project,local', '--permission-mode', permissao);
    if (mcpConfig) args.push('--mcp-config', mcpConfig);
    if (liberadas.length) args.push('--allowedTools', ...liberadas);
    if (proibidas.length) args.push('--disallowedTools', ...proibidas);
    if (sistemaExtra) args.push('--append-system-prompt', sistemaExtra);
    for (const d of pastasExtras) args.push('--add-dir', d);
  } else {
    args.push('--strict-mcp-config', '--setting-sources', '', '--tools', ferramentas.join(','));
    if (ferramentas.length) args.push('--permission-mode', 'acceptEdits');
  }
  if (modelo) args.push('--model', modelo);
  let texto = '', final = null, erro = null;
  await rodarCli('claude', args, {
    prompt, cwd: pasta, tempoMax,
    // MCP_TOOL_TIMEOUT: delegar ao GPT pode levar vários minutos
    env: { ...ambienteDaConta('ANTHROPIC_API_KEY'), MCP_TOOL_TIMEOUT: '3600000' },
    aoLinha: e => {
      const r = lerEventoClaude(e);
      if (!r) return;
      if (r.parcial) { texto += r.parcial; aoEscrever(texto); }
      if (r.acao) { aoAgir(r.acao); texto += '\n\n'; }
      if (r.time) { aoTime(r.time); texto += '\n\n'; }
      if ('final' in r) { final = r.final; erro = r.erro; }
    },
  });
  if (erro) throw new Error(`Claude: ${erro}`);
  return (final ?? texto).trim();
}
