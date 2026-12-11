---
name: time-ia
description: Coloca Claude, GPT (Codex) e Muse para trabalhar juntos como um time, usando as contas do próprio usuário, com a tela visual ao vivo. Use quando o usuário disser "/time-ia", "chama o time", "abre o time de ia", "coloca as três IAs", "Claude, GPT e Muse juntos", "time de IA", "quero que o GPT revise", "debate entre as IAs", ou pedir um trabalho completo (site, página, campanha, conteúdo, código) que se beneficie de uma IA executando, outra revisando e outra criando. Também serve para instalar, verificar ou consertar o Time de IA ("instalar time de ia", "time-ia verificar", "o muse não responde").
---

# Time de IA — Claude, GPT e Muse trabalhando juntos

Criado por **João Paulo — @joaopauloibes**.

O comando `time-ia` sobe uma tela local (http://127.0.0.1:4747) onde as três IAs
trabalham juntas e você assiste tudo ao vivo: quem está falando, o que cada uma pediu
para a outra e o que está fazendo no computador.

| IA | Papel | Como entra |
|---|---|---|
| **Claude** (Claude Code) | maestro: entende, divide, executa, entrega | sua assinatura Claude |
| **GPT** (Codex CLI) | engenheiro e revisor crítico, edita e testa | seu login do ChatGPT |
| **Muse** (muse.ai) | criativo: copy, ideias, nomes, tom de voz | sua aba logada no Chrome |

## Como usar

1. **Ver se está tudo pronto:** rode `time-ia verificar`. Precisa aparecer ✅ nas três.
   Se algo der ❌, siga a seção "Consertar" abaixo.
2. **Abrir a tela:** rode `time-ia` (abre o navegador sozinho).
3. Na tela, escolha o modo:
   - **Executar**: o trabalho é feito de verdade dentro de um projeto (escolha a pasta).
   - **Debater**: as três discutem e entregam um documento (ideias, roteiro, plano).
4. Escreva a tarefa e envie. Durante o trabalho você pode mandar recados; eles chegam
   ao time na próxima troca.

Pelo terminal, sem abrir a tela:

```bash
time-ia "Crie 3 roteiros de Reels sobre X"            # debate e entrega
time-ia -p ~/Projetos/meu-site "Crie a página de contato"  # executa no projeto
time-ia -p . "Revise e melhore este projeto"           # projeto da pasta atual
```

O resultado de cada trabalho fica em `trabalho/<data>-<tarefa>/entrega.md`, dentro da
pasta do time-ia.

## Quando o usuário pedir pelo Claude Code

Se o usuário pedir "chama o time para fazer X" aqui no Claude Code:

1. Rode `time-ia verificar` e confira as três contas.
2. Pergunte (com AskUserQuestion) em qual projeto o time deve trabalhar, se não estiver claro.
3. Rode `time-ia -p <pasta> "<tarefa do usuário>"` em segundo plano e avise que a tela
   está em http://127.0.0.1:4747 para ele acompanhar.
4. No fim, leia o `entrega.md` da sessão e resuma para o usuário.

## Consertar

| Sintoma | O que fazer |
|---|---|
| Claude ❌ | rode `claude` uma vez e faça login (`/login`). Não deixe `ANTHROPIC_API_KEY` definida. |
| GPT ❌ | rode `codex login` e entre com a conta do ChatGPT. |
| Muse ❌ "Chrome sem depuração remota" | no Chrome, abra `chrome://inspect/#remote-debugging` e ligue a opção; aceite o aviso. |
| Muse ❌ "faça login" | abra https://muse.ai no Chrome e entre na sua conta. |
| `time-ia` não encontrado | na pasta do projeto rode `npm install` e depois `npm link`. |
| Porta 4747 ocupada | `TIME_PORTA=4848 time-ia` |

Documentação completa: README.md do repositório.
