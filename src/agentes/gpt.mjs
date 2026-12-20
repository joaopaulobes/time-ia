// GPT pelo Codex CLI oficial da OpenAI (`codex exec`), logado com a conta do ChatGPT.
// Sem OPENAI_API_KEY no ambiente: com ela, o uso iria para a API paga.
import { rodarCli, ambienteDaConta } from './processo.mjs';

export function lerEventoCodex(e) {
  const it = e.item;
  if (e.type === 'item.started' && it?.type === 'command_execution') return { acao: `$ ${String(it.command).replace(/^\/bin\/\w+ -lc /, '').slice(0, 90)}` };
  if (e.type === 'item.started' && it?.type === 'web_search') return { acao: `busca › ${it.query || ''}` };
  if (e.type === 'item.started' && it?.type === 'mcp_tool_call') {
    if (it.server === 'time') return null; // a tela mostra pelo servidor
    return { acao: `${it.server === 'navegador' ? 'navegador' : it.server} › ${it.tool}` };
  }
  if (e.type === 'item.completed' && it?.type === 'file_change')
    return { acao: `editou › ${(it.changes || []).map(c => String(c.path).split('/').pop()).join(', ').slice(0, 90)}` };
  if (e.type === 'item.completed' && it?.type === 'reasoning') return { acao: `pensando › ${String(it.text || '').replace(/[*#]/g, '').replace(/\s+/g, ' ').slice(0, 90)}` };
  if ((e.type === 'item.completed' || e.type === 'item.updated') && it?.type === 'agent_message') return { texto: it.text || '' };
  if (e.type === 'turn.failed' || e.type === 'error') return { erro: e.error?.message || e.message || 'falhou' };
  return null;
}

// Servidores MCP no formato que o Codex aceita em `-c` (TOML).
const toml = v => typeof v === 'string' ? JSON.stringify(v)
  : Array.isArray(v) ? `[${v.map(toml).join(',')}]`
  : typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${k}=${toml(x)}`).join(',')}}` : String(v);

export function argsMcpCodex(servidores = {}) {
  const a = [];
  for (const [nome, s] of Object.entries(servidores))
    for (const [k, v] of Object.entries(s)) a.push('-c', `mcp_servers.${nome}.${k}=${toml(v)}`);
  return a;
}

export async function falarGpt(prompt, {
  pasta, modelo, sandbox = 'read-only', rede = false, mcp, tempoMax, imagens = [], aoEscrever = () => {}, aoAgir = () => {},
}) {
  // -i aceita vários valores: fica logo depois de `exec`, e a flag seguinte fecha a lista (o `-` final é o prompt)
  const args = ['exec', ...imagens.flatMap(img => ['-i', img]), '--json', '--skip-git-repo-check', '--ephemeral', '-s', sandbox, '-c', 'approval_policy="never"', '-C', pasta];
  if (sandbox === 'workspace-write' && rede) args.push('-c', 'sandbox_workspace_write.network_access=true');
  if (mcp) args.push(...argsMcpCodex(mcp));
  if (modelo) args.push('-m', modelo);
  args.push('-');
  let texto = '', erro = null;
  await rodarCli('codex', args, {
    prompt, cwd: pasta, env: ambienteDaConta('OPENAI_API_KEY'), tempoMax,
    aoLinha: e => {
      const r = lerEventoCodex(e);
      if (!r) return;
      if (r.acao) aoAgir(r.acao);
      if (r.texto) { texto = r.texto; aoEscrever(texto); }
      if (r.erro) erro = r.erro;
    },
  });
  if (erro && !texto) throw new Error(`GPT: ${erro}`);
  return texto.trim();
}
