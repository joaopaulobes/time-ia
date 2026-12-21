import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ehTime, portaLivre, escolherPorta } from '../src/porta.mjs';

// sobe um servidor qualquer numa porta livre do sistema e devolve a porta
const subir = handler => new Promise(ok => {
  const s = createServer(handler);
  s.listen(0, '127.0.0.1', () => ok({ porta: s.address().port, fechar: () => new Promise(r => s.close(r)) }));
});
const json = (res, obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

test('outro programa na porta não é o time (era o bug: a tarefa ia parar nele)', async () => {
  const outro = await subir((req, res) => json(res, { ok: true, nome: 'cortex' }));
  try {
    assert.equal(await ehTime(outro.porta), false);
    // só consulta a porta do outro programa: as vizinhas podem ser de outros testes rodando em paralelo
    const buscar = (url, o) => url.includes(`:${outro.porta}/`) ? fetch(url, o) : Promise.reject(new Error('fechada'));
    const r = await escolherPorta(outro.porta, { faixa: 5, buscar });
    assert.equal(r.aberto, false);
    assert.notEqual(r.porta, outro.porta, 'precisa pular a porta do outro programa');
    assert.equal(await portaLivre(r.porta), true);
  } finally { await outro.fechar(); }
});

test('time aberto responde /quem e é reaproveitado', async () => {
  const time = await subir((req, res) => req.url === '/quem' ? json(res, { app: 'time-ia', versao: '1.2.0' }) : json(res, {}));
  try {
    assert.equal(await ehTime(time.porta), true);
    assert.deepEqual(await escolherPorta(time.porta, { faixa: 1 }), { porta: time.porta, aberto: true });
  } finally { await time.fechar(); }
});

test('time aberto em versão antiga (sem /quem) é reconhecido pelo /status', async () => {
  const antigo = await subir((req, res) => {
    if (req.url === '/status') return json(res, { claude: { ok: true }, gpt: { ok: true }, muse: { ok: false } });
    res.writeHead(404); res.end('{"erro":"não encontrado"}');
  });
  try { assert.equal(await ehTime(antigo.porta), true); } finally { await antigo.fechar(); }
});

test('porta fixada pelo dono e ocupada por outro programa: erro claro, sem trocar de porta', async () => {
  const outro = await subir((req, res) => json(res, {}));
  try {
    await assert.rejects(escolherPorta(outro.porta, { faixa: 1 }), /ocupada por outro programa/);
  } finally { await outro.fechar(); }
});

test('porta livre: o time sobe nela', async () => {
  const s = await subir(() => {});
  const porta = s.porta; await s.fechar();
  assert.deepEqual(await escolherPorta(porta, { faixa: 1 }), { porta, aberto: false });
});
