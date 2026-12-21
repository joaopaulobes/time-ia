// Escolhe a porta da tela do time sem cair em outro programa.
// Antes: qualquer coisa respondendo na 4747 era tratada como "o time já está aberto",
// e a tarefa ia parar num programa que não tinha nada a ver.
import { createServer } from 'node:net';

export const APP = 'time-ia';
export const FAIXA = 20;

// Um servidor do time responde /quem com {app:'time-ia'}.
// Versões até a 1.1.0 não tinham /quem: elas se reconhecem pelo /status com as três contas.
export async function ehTime(porta, { buscar = globalThis.fetch, tempo = 1500 } = {}) {
  const pedir = async caminho => {
    const r = await buscar(`http://127.0.0.1:${porta}${caminho}`, { signal: AbortSignal.timeout(tempo) });
    if (!r.ok) return null;
    return r.json().catch(() => null);
  };
  try {
    const quem = await pedir('/quem');
    if (quem) return quem.app === APP;
  } catch { return false; }
  try {
    const s = await pedir('/status');
    return !!(s && typeof s === 'object' && ['claude', 'gpt', 'muse'].every(k => s[k] && typeof s[k].ok === 'boolean'));
  } catch { return false; }
}

export function portaLivre(porta) {
  return new Promise(ok => {
    const s = createServer();
    s.once('error', () => ok(false));
    s.listen(porta, '127.0.0.1', () => s.close(() => ok(true)));
  });
}

// 1º procura um time já aberto na faixa; se não houver, pega a primeira porta livre.
// Com a porta fixada pelo dono (TIME_PORTA), a faixa é só ela.
export async function escolherPorta(base, { faixa = FAIXA, ...o } = {}) {
  for (let p = base; p < base + faixa; p++) if (await ehTime(p, o)) return { porta: p, aberto: true };
  for (let p = base; p < base + faixa; p++) if (await portaLivre(p)) return { porta: p, aberto: false };
  throw new Error(faixa === 1
    ? `A porta ${base} está ocupada por outro programa. Feche esse programa ou rode sem TIME_PORTA.`
    : `As portas ${base} a ${base + faixa - 1} estão todas ocupadas por outros programas.`);
}
