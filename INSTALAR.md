# Instalação guiada do Time de IA (para o Claude Code seguir)

> Este arquivo é lido pelo **Claude Code** de quem comprou o Time de IA.
> Criado por **João Paulo — @joaopaulobes**.
>
> Se você é uma pessoa lendo: basta colar no seu Claude Code
> `Instale o Time de IA seguindo https://github.com/joaopaulobes/time-ia/blob/main/INSTALAR.md`
> e ele faz o resto com você.

---

## Instruções para o Claude Code

Você vai instalar o Time de IA no computador desta pessoa. Fale em português do Brasil,
de forma simples, como quem ajuda alguém que nunca programou. Faça uma etapa por vez,
diga o que está fazendo em uma frase e confira cada resultado antes de seguir.

**Regras:**
- Nunca peça senhas, chaves ou códigos no chat. Logins são feitos pela própria pessoa,
  no navegador ou no terminal.
- Comandos interativos (logins) a pessoa roda ela mesma: peça para ela digitar
  `! comando` aqui no Claude Code (o `!` roda o comando nesta sessão).
- Não apague nem altere nada que já exista no computador. Se algo já estiver instalado,
  só confirme a versão e siga.
- Se uma etapa falhar, explique o erro em linguagem simples, tente a correção indicada
  e só então siga.

### Etapa 1 — Descobrir o sistema

Descubra se é **Mac** ou **Windows** (ou Linux) e guarde isso para as próximas etapas.
No Windows, use PowerShell nos comandos.

### Etapa 2 — Conferir as ferramentas básicas

Confira cada uma com o comando de versão. Se faltar, instale:

| Ferramenta | Conferir | Mac | Windows |
|---|---|---|---|
| Node.js 20 ou mais novo | `node -v` | `brew install node` (sem Homebrew: baixe o instalador "LTS" em https://nodejs.org) | `winget install OpenJS.NodeJS.LTS` |
| Git | `git --version` | `xcode-select --install` | `winget install Git.Git` |
| Google Chrome | abrir o Chrome | https://www.google.com/chrome | `winget install Google.Chrome` |

No Windows, depois de instalar Node ou Git, peça para a pessoa **fechar e abrir de novo**
o Claude Code (o terminal só enxerga programas novos depois de reaberto).

### Etapa 3 — Baixar o Time de IA

Clone o repositório na pasta do usuário:

- Mac: `git clone https://github.com/joaopaulobes/time-ia.git ~/time-ia`
- Windows: `git clone https://github.com/joaopaulobes/time-ia.git $HOME\time-ia`

Se a pasta já existir, entre nela e rode `git pull` (é uma atualização). A partir da versão 1.1.0 o
`time-ia` também se atualiza sozinho toda vez que é aberto.

Depois, dentro da pasta `time-ia`:

```bash
npm install
npm link
```

`npm link` cria o comando `time-ia` no computador. Confira com `time-ia --help`
(no Windows, se não achar, reabra o terminal). Se o `npm link` der erro de permissão
no Mac, use `sudo npm link` e avise a pessoa que vai pedir a senha do computador.

### Etapa 4 — GPT (Codex CLI)

```bash
npm install -g @openai/codex
```

Peça para a pessoa rodar o login ela mesma, digitando aqui:

```
! codex login
```

Vai abrir o navegador para entrar com a conta do **ChatGPT** (qualquer plano pago:
Plus, Pro, Business). Confira depois com `codex login status`: precisa dizer
"Logged in using ChatGPT".

### Etapa 5 — Pacote de skills e navegadores

Dentro da pasta `time-ia`:

```bash
npm run instalar
```

Isso instala:
- o **pacote de skills** (80+ skills de design, copy, vídeo, motion, social media e
  código, cada uma baixada do repositório original do autor, mais a skill `time-ia`);
- os dois **navegadores** no Claude Code: `chrome-devtools` (um Chrome isolado para
  testar páginas) e `chrome-meu` (o Chrome da pessoa, logado).

Mostre para a pessoa quantas skills foram instaladas.

### Etapa 6 — Muse e o Chrome

O Muse não tem API: o time conversa com ele pela aba do Chrome da pessoa.

1. Peça para a pessoa abrir no Chrome: `chrome://inspect/#remote-debugging`
2. Ligar a opção **"Allow remote debugging for this browser instance"**
   (em português: "Permitir depuração remota"). Precisa do Chrome 144 ou mais novo
   (confira em `chrome://settings/help`).
3. Abrir https://muse.ai e entrar na conta.
   Se a pessoa **ainda não tem conta** no Muse, ofereça (é opcional, nunca insista):
   criar pelo https://muse.ai/join e, em até 48 horas depois de entrar, resgatar o
   código de convite **`9ZX6WS`** em Configurações do Muse. Ela e o autor ganham
   tokens extras do Muse; não muda nada no Time de IA. Se ela não quiser, siga em frente.
4. Na primeira vez que o time se conectar, o Chrome mostra um aviso pedindo permissão:
   a pessoa clica em **Permitir**.

### Etapa 7 — Pasta de projetos

Crie a pasta onde a pessoa vai guardar os projetos que o time executa:

- Mac: `mkdir -p ~/Projetos`
- Windows: `New-Item -ItemType Directory -Force $HOME\Projetos`

### Etapa 8 — Conferir as três contas

```bash
time-ia verificar
```

Precisa aparecer ✅ para **Claude**, **GPT** e **Muse**. Se algum der ❌:

| Sintoma | Correção |
|---|---|
| Claude ❌ | rodar `! claude` e fazer `/login` com a conta Claude (Pro ou Max). Se existir a variável `ANTHROPIC_API_KEY`, o time ignora, mas avise a pessoa. |
| GPT ❌ | repetir `! codex login`. |
| Muse ❌ "Chrome sem depuração remota" | repetir a Etapa 6, itens 1 e 2. |
| Muse ❌ "faça login" | entrar em https://muse.ai no Chrome. |

### Etapa 9 — Primeira tarefa

Rode `time-ia` (abre a tela em http://127.0.0.1:4747). Sugira para a pessoa, no modo
**Debater**, uma tarefa curta para ver o time funcionando, por exemplo:

> "Criem 3 ideias de post para o meu Instagram sobre o meu trabalho."

Explique o que ela está vendo: os três pilares (Claude, Muse e GPT), as mensagens que
passam entre eles, a conversa do time e o terminal de ações.

Termine dizendo:

> Pronto! Seu Time de IA está instalado. Para usar de novo, é só abrir o terminal e
> digitar `time-ia`. No modo **Executar**, escolha uma pasta em Projetos e o time
> trabalha de verdade dentro dela.
>
> Time de IA, criado por João Paulo — @joaopaulobes
