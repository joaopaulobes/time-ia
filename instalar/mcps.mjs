#!/usr/bin/env node
// Liga no Claude Code os dois navegadores que o time usa (Mac, Windows e Linux):
//   chrome-devtools → um Chrome isolado para testar páginas
//   chrome-meu      → o SEU Chrome (logado), via depuração remota
// Se já existir um MCP com o mesmo nome, mantém o seu.
import { executar } from '../src/agentes/processo.mjs';

const npx = process.platform === 'win32' ? ['cmd', '/c', 'npx'] : ['npx'];
const MCPS = {
  'chrome-devtools': [...npx, '-y', 'chrome-devtools-mcp@latest'],
  'chrome-meu': [...npx, '-y', 'chrome-devtools-mcp@latest', '--autoConnect'],
};

for (const [nome, comando] of Object.entries(MCPS)) {
  try {
    await executar('claude', ['mcp', 'get', nome]);
    console.log(`  • ${nome} já estava configurado, mantive`);
  } catch {
    try {
      await executar('claude', ['mcp', 'add', '--scope', 'user', nome, '--', ...comando]);
      console.log(`  ✓ ${nome} adicionado ao Claude Code`);
    } catch (e) {
      console.log(`  ✗ ${nome}: ${String(e.stderr || e.message).trim().split('\n').pop()}`);
      process.exitCode = 1;
    }
  }
}
