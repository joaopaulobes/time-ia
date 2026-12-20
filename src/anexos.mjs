// Anexos: imagens e arquivos que o dono manda pelo painel (clipe, colar ou arrastar),
// e as mídias que o Muse gera e o time baixa para o disco.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

export const LIMITES = { arquivos: 10, bytes: 20 * 1024 * 1024 };

const EXT_POR_TIPO = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/heic': '.heic',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
  'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/mp4': '.m4a',
  'application/pdf': '.pdf', 'text/plain': '.txt', 'text/csv': '.csv', 'text/markdown': '.md', 'application/json': '.json',
};

export const extensaoDoTipo = tipo => EXT_POR_TIPO[String(tipo).split(';')[0].trim().toLowerCase()] || '';

// nome seguro: sem pastas, sem caracteres estranhos, com extensão coerente com o conteúdo
export function nomeSeguro(nome, tipo, n = 1) {
  const base = String(nome || '').split(/[\\/]/).pop().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w.-]+/g, '-').replace(/^[-.]+|-+$/g, '').slice(0, 60);
  const ext = extname(base).toLowerCase() || extensaoDoTipo(tipo) || '.bin';
  const semExt = (extname(base) ? base.slice(0, -extname(base).length) : base) || `anexo-${n}`;
  return `${String(n).padStart(2, '0')}-${semExt}${ext}`;
}

// "data:image/png;base64,AAAA" → { tipo, buf }
export function lerDataUrl(dados) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(String(dados || ''));
  if (!m) return null;
  const buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]));
  return { tipo: m[1] || 'application/octet-stream', buf };
}

// Grava os anexos em <pasta>/anexos e devolve os caminhos absolutos.
export async function salvarAnexos(pasta, anexos = [], inicio = 1) {
  const lista = (Array.isArray(anexos) ? anexos : []).slice(0, LIMITES.arquivos);
  if (!lista.length) return [];
  const destino = join(pasta, 'anexos');
  await mkdir(destino, { recursive: true });
  const caminhos = [];
  for (const [i, a] of lista.entries()) {
    const d = lerDataUrl(a?.dados);
    if (!d || !d.buf.length) continue;
    if (d.buf.length > LIMITES.bytes) throw new Error(`o anexo "${a.nome}" passa de ${LIMITES.bytes / 1024 / 1024} MB`);
    const caminho = join(destino, nomeSeguro(a.nome, d.tipo, inicio + i));
    await writeFile(caminho, d.buf);
    caminhos.push(caminho);
  }
  return caminhos;
}

export const ehImagem = c => /\.(png|jpe?g|webp|gif|heic)$/i.test(c);

// Texto que vai junto da tarefa para as IAs saberem dos arquivos.
export function textoDosAnexos(caminhos) {
  if (!caminhos.length) return '';
  return `\n\n📎 O dono anexou ${caminhos.length === 1 ? 'este arquivo' : 'estes arquivos'} (abra e leve em conta; imagens você pode ver com a ferramenta de leitura):\n${caminhos.map(c => `- ${c}`).join('\n')}`;
}
