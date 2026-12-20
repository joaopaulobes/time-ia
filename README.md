<div align="center">

# Time de IA

**Claude, GPT e Muse trabalhando juntos como um time, cada um pela SUA conta.**

Você escolhe o projeto e descreve a tarefa. O Claude conduz com **tudo** o que o seu Claude Code tem (skills, subagentes, terminal, navegador), delega partes ao GPT, pede ao Muse o que é criativo e de contexto, e os três se consultam e se revisam até a entrega. Você vê tudo ao vivo numa tela e pode mandar recados no meio do caminho.

![Node](https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white)
![Dependências](https://img.shields.io/badge/depend%C3%AAncias-1-blue)
![Testes](https://img.shields.io/badge/testes-44%20verdes-30D158)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-lightgrey)
![Mac](https://img.shields.io/badge/macOS-ok-000?logo=apple)
![Windows](https://img.shields.io/badge/Windows-ok-0078D4?logo=windows)
![Skills](https://img.shields.io/badge/skills-81-8E5CF7)

Criado por **João Paulo — [@joaopaulobes](https://instagram.com/joaopaulobes)**

</div>

> **Instalação em 1 passo:** abra o Claude Code e cole
>
> ```
> Instale o Time de IA seguindo https://github.com/joaopaulobes/time-ia/blob/main/INSTALAR.md
> ```
>
> O seu Claude Code confere o que falta no computador (Mac ou Windows), instala, liga o pacote de skills e te guia nos logins.

## Sumário

- [📖 Sobre](#-sobre)
- [📸 Preview](#-preview)
- [✨ Como o time trabalha](#-como-o-time-trabalha)
- [🚀 Instalação](#-instalação)
- [🧰 Pacote de skills](#-pacote-de-skills)
- [🕹️ Uso](#️-uso)
- [🔄 Atualizações](#-atualizações)
- [⚙️ Configuração](#️-configuração)
- [🛟 Redundância](#-redundância)
- [🏗️ Arquitetura](#️-arquitetura)
- [🧠 Decisões](#-decisões)
- [🩺 Problemas comuns](#-problemas-comuns)
- [⚠️ Limites e termos de uso](#️-limites-e-termos-de-uso)
- [📄 Licença](#-licença)

## 📖 Sobre

A maioria das "equipes de IA" usa chaves de API e cobra por uso. Aqui não: cada IA roda pelo **app oficial da própria pessoa**, com o login que ela já tem.

| IA | Como entra no time | Conta usada | Custo extra |
|---|---|---|---|
| **Claude** | [Claude Code](https://claude.com/claude-code) (`claude -p`) | assinatura Claude (Pro/Max) | nenhum |
| **GPT** | [Codex CLI](https://github.com/openai/codex) (`codex exec`) | conta ChatGPT (Plus/Pro) | nenhum |
| **Muse** | o seu Chrome, na aba muse.ai, já logado | conta Muse | nenhum |

O uso sai dos limites normais de cada plano.

## 📸 Preview

<table>
<tr><td width="74%"><img src="docs/screenshots/desktop.jpg" alt="Tela do Time de IA no computador"></td><td><img src="docs/screenshots/mobile.jpg" alt="Tela do Time de IA no celular"></td></tr>
<tr><td align="center">Computador</td><td align="center">Celular / janela estreita</td></tr>
</table>

A tela é local (`http://127.0.0.1:4747`). Nela você acompanha:

- os três pilares acendendo quando cada IA está pensando ou escrevendo;
- as mensagens viajando de uma IA para a outra (pedidos, críticas, revisão);
- a conversa completa, com o texto chegando em tempo real;
- o terminal "o que estão fazendo", com as ações reais (arquivos gravados, comandos);
- a fase atual: Plano → Contribuições → Debate → Entrega → Revisão.

## ✨ Como o time trabalha

Há dois modos, escolhidos na tela (ou com `--debate` no terminal).

### Executar (padrão): trabalho real dentro do projeto

```
Você ──tarefa + projeto──▶ Claude (maestro, Claude Code completo)
                              │  skills · subagentes · terminal · chrome-meu · chrome-devtools
                              │
        MCP "time" ───────────┼──────────────────────────────┐
        pedir_ao_gpt          │                perguntar_ao_muse
              ▼               │                              ▼
     GPT (Codex, no projeto)  │                   Muse (no seu Chrome)
     lê, roda, edita, testa   │                   copy, ideias, contexto do dono
     navegador isolado        │
     └─ também chama ─▶ perguntar_ao_muse / perguntar_ao_claude
                              ▼
     entender → consultar → executar → verificar (testes + navegador + revisão do GPT) → entregar
```

- **Uma IA chama a outra de verdade.** O MCP `time` fica dentro do Claude Code e do Codex. Quando o Claude chama `pedir_ao_gpt`, o GPT trabalha na pasta do projeto (com `pode_editar`, ele altera arquivos). Quando o GPT precisa, ele chama `perguntar_ao_muse` ou `perguntar_ao_claude`. Na terceira chamada em cadeia ninguém chama mais ninguém, para não virar loop.
- **Todas as skills e MCPs do Claude Code do dono** (`--setting-sources user,project,local`): o CLAUDE.md do projeto, as skills do projeto e as suas, o chrome-meu (seu Chrome logado) e o chrome-devtools (Chrome isolado para testar páginas).
- **Recados:** chegam grudados na próxima resposta de qualquer ferramenta do time, e o maestro obedece na hora.
- **Segurança:** o Claude roda em `acceptEdits` só com as ferramentas de `ferramentasLiberadas` (terminal, arquivos, skills, subagentes, navegador, time). Conectores como Gmail ficam carregados, mas bloqueados. O GPT edita só dentro do projeto (sandbox `workspace-write`). E nada externo e irreversível (deploy, push, envio, publicação) acontece sem estar escrito na tarefa.

### Debater: ideias e documentos

```
Você ──tarefa──▶ Claude (coordenador)
                   │ plano + um pedido para cada colega
          ┌────────┴────────┐
          ▼                 ▼
         GPT               Muse          ← contribuem em paralelo
          └────────┬────────┘
                   ▼
           DEBATE (os três)              ← cada um lê tudo, aponta o ponto
                   │                        mais fraco de um colega, responde
                   ▼                        perguntas e melhora a própria parte
         Claude grava entrega.md
                   │
                   ▼
           GPT revisa: APROVADO ou AJUSTAR → Claude corrige
```

- **Recados no meio do trabalho:** enquanto o time trabalha, o campo de texto vira "Mandar recado". O recado entra na conversa na fase seguinte ("use tom mais informal", "o público é B2B"…).
- **Se uma IA cair, o time vai buscá-la** (veja [Redundância](#-redundância)). Se ela não voltar, o time termina sem ela e avisa na tela.
- **Tudo fica salvo** em `trabalho/AAAA-MM-DD-HHMM-tarefa/`: `entrega.md` (e outros arquivos que a tarefa pedir), `ata.md` (a conversa inteira) e `eventos.jsonl` (o registro técnico).

## 🚀 Instalação

### O jeito fácil (recomendado)

Com o [Claude Code](https://claude.com/claude-code) instalado e logado, cole nele:

```
Instale o Time de IA seguindo https://github.com/joaopaulobes/time-ia/blob/main/INSTALAR.md
```

Ele segue o [`INSTALAR.md`](INSTALAR.md) etapa por etapa, no Mac ou no Windows.

### Na mão

**Você precisa de:** Node.js 20+, Git, Google Chrome 144+, conta **Claude** (Pro ou Max), conta **ChatGPT** (Plus ou superior) e conta **Muse**.

| | Mac | Windows (PowerShell) |
|---|---|---|
| Node.js | `brew install node` | `winget install OpenJS.NodeJS.LTS` |
| Git | `xcode-select --install` | `winget install Git.Git` |
| Claude Code | `curl -fsSL https://claude.ai/install.sh \| bash` | `irm https://claude.ai/install.ps1 \| iex` |

```bash
# 1. GPT (Codex CLI) e logins com as SUAS contas
npm install -g @openai/codex
claude          # dentro dele: /login  (conta Claude, não a API)
codex login     # abre o navegador: entre com a conta ChatGPT

# 2. o time
git clone https://github.com/joaopaulobes/time-ia.git ~/time-ia
cd ~/time-ia
npm install
npm link            # cria o comando `time-ia`
npm run instalar    # pacote de skills + navegadores no Claude Code
```

**3. Muse:** no Chrome, abra `chrome://inspect/#remote-debugging` e ligue **"Permitir depuração remota"**. Entre em [muse.ai](https://muse.ai) e deixe a aba aberta. Na primeira conexão, o Chrome pergunta se pode: clique em Permitir.

**4. Confira:**

```bash
time-ia verificar
# ✅ Claude  logado · plano max
# ✅ GPT     Logged in using ChatGPT
# ✅ Muse    aba muse.ai conectada
```

> **Windows:** `claude`, `codex` e `npx` instalados pelo npm são atalhos `.cmd`. O time acha sozinho o programa por trás deles (`src/agentes/processo.mjs`), então não precisa de nenhum ajuste.

## 🧰 Pacote de skills

`npm run instalar` liga no seu Claude Code **81 skills**: a skill `time-ia` (que ensina o Claude Code a chamar o time) e 80 skills de design, copy, social media, vídeo, motion e código.

Elas não ficam copiadas aqui: cada uma é baixada **do repositório original do autor** para `~/.claude/vendor-skills/` e ligada em `~/.claude/skills/` (no Windows, por *junction*, sem precisar de administrador). Assim você recebe as atualizações de cada autor rodando `npm run skills` de novo. Uma skill sua com o mesmo nome **nunca** é sobrescrita.

| Repositório | Skills | Quais | Licença |
|---|---|---|---|
| [JimLiu/baoyu-skills](https://github.com/JimLiu/baoyu-skills) | 9 | `baoyu-xhs-images`, `baoyu-cover-image`, `baoyu-infographic`, `baoyu-slide-deck`, `baoyu-article-illustrator`, `baoyu-image-gen`, `baoyu-compress-image`, `baoyu-diagram`, `baoyu-comic` | MIT |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | 1 | `design-taste-frontend` | MIT |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | 1 | `hallmark` | MIT |
| [Tejashmakwana/motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing) | 1 | `motionmaxxing` | Apache-2.0 |
| [anthropics/skills](https://github.com/anthropics/skills) | 8 | `canvas-design`, `frontend-design`, `skill-creator`, `webapp-testing`, `mcp-builder`, `theme-factory`, `web-artifacts-builder`, `algorithmic-art` | ver repositório |
| [bangtutorial/bang-motion](https://github.com/bangtutorial/bang-motion) | 1 | `bang-motion` | MIT |
| [browser-use/video-use](https://github.com/browser-use/video-use) | 2 | `video-use`, `manim-video` | MIT |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | 3 | `ad-creative`, `copywriting`, `social-content` | MIT |
| [diffusionstudio/lottie](https://github.com/diffusionstudio/lottie) | 1 | `text-to-lottie` | MIT |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | 7 | `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use`, `reverse-any-video`, `style-sampling`, `slideshow` | ver repositório |
| [iart-ai/motion-skills](https://github.com/iart-ai/motion-skills) | 6 | `animation-principles`, `motion-art-direction`, `chart-animation`, `lower-thirds`, `talking-head-b-roll`, `animated-infographic` | MIT |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 2 | `ui-ux-pro-max`, `banner-design` | MIT |
| [remotion-dev/skills](https://github.com/remotion-dev/skills) | 12 | `remotion-best-practices`, `remotion-captions`, `remotion-create`, `remotion-docs`, `remotion-elements`, `remotion-interactivity`, `remotion-maps`, `remotion-markup`, `remotion-multimedia`, `remotion-render`, `remotion-studio`, `remotion-upgrade` | ver repositório |
| [social-media-skills/skills](https://github.com/social-media-skills/skills) | 24 | `carousel-writer`, `hook-writer`, `caption-writer`, `brand-profile`, `voice-builder`, `content-pillars`, `content-calendar`, `batch-content-plan`, `design-and-templates`, `quote-cards-and-text-graphics`, `infographic-and-data-viz`, `thumbnail-design`, `image-prompt`, `nano-banana`, `reels-script`, `short-form-video-script`, `instagram-growth`, `cross-platform-repurposing`, `platform-specs-and-validation`, `viral-reverse-engineering`, `scripting-and-storyboarding`, `linkedin-post-writer`, `tiktok-photo-mode`, `trend-jacking` | MIT |
| [vincentsch/explainroo](https://github.com/vincentsch/explainroo) | 1 | `explainroo` | MIT |
| [yanliudesign/mono-color-skill](https://github.com/yanliudesign/mono-color-skill) | 1 | `mono-color` | MIT |

Créditos e licenças são de cada autor. Para ver a lista sem instalar: `node instalar/skills.mjs --listar`.

## 🕹️ Uso

```bash
time-ia                                        # abre a tela: escolha modo e projeto, digite a tarefa
time-ia -p ~/Projetos/meu-site "Crie a página X"  # executa dentro do projeto
time-ia -p . "Corrija os testes que falham"    # projeto = pasta atual
time-ia "Pesquise e resuma X"                  # executa sem projeto (pasta própria em trabalho/)
time-ia --debate "5 ideias de reels sobre X"   # modo debate
time-ia "use tom informal"                     # com o time rodando: vira recado
time-ia verificar                              # confere as três contas
time-ia atualizar                              # baixa a versão nova agora
```

**Anexos:** na tela, use o clipe 📎, cole (Ctrl/Cmd+V) ou arraste imagens, PDFs e arquivos para a caixa da tarefa (até 10, 20 MB cada). Eles vão para `trabalho/<tarefa>/anexos/`: o Claude abre e lê, e o GPT recebe as imagens direto.

**Mídia do Muse:** quando o Muse gera imagem ou vídeo, o time baixa o arquivo para `trabalho/<tarefa>/midia/` e segue o trabalho com o caminho dele. Nada fica só como link.

| Comando | O que faz |
|---|---|
| `npm start` | o mesmo que `time-ia` |
| `npm run verificar` | o mesmo que `time-ia verificar` |
| `npm run instalar` | instala o pacote de skills e os navegadores no Claude Code |
| `npm run skills` | só o pacote de skills (também atualiza) |
| `npm test` | roda os testes (protocolo, MCP, anexos, atualização, Windows) |
| `time-ia atualizar` | baixa a versão nova na hora |
| `time-ia --help` | mostra os comandos |

## 🔄 Atualizações

Toda vez que você abre o `time-ia`, ele confere o repositório oficial e, se houver versão nova, **se atualiza sozinho** e mostra o que mudou:

```
✨ Time de IA atualizado (2 novidades):
   • anexos no painel, mídia do muse salva no disco e nova tentativa nas chamadas entre ias
   • atualização automática ao abrir
```

- **Seu trabalho fica intacto:** a pasta `trabalho/` e o `time.config.local.json` nunca são tocados.
- **Se você alterou arquivos do Time de IA**, ele avisa e não sobrescreve nada: guarde suas mudanças e rode `time-ia atualizar`.
- **Sem internet**, ele só segue na versão que você tem.
- Para desligar: `TIME_SEM_ATUALIZAR=1 time-ia`.

Instalou antes da versão 1.1.0? Rode uma vez dentro da pasta do Time de IA: `git pull` (ou cole de novo a frase de instalação no Claude Code). Daí em diante, ele se atualiza sozinho.

## ⚙️ Configuração

Edite `time.config.json`, ou crie um `time.config.local.json` só com o que muda (ele fica fora do git):

```json
{
  "rodadasDeDebate": 2,
  "agentes": {
    "muse": { "ativo": false },
    "claude": { "modelo": "sonnet" }
  }
}
```

| Chave | Padrão | Para quê |
|---|---|---|
| `modoPadrao` | `executar` | `executar` ou `debater` |
| `pastaDeProjetos` | `~/Projetos` | de onde a tela lista os projetos |
| `permissaoClaude` | `acceptEdits` | modo de permissão do maestro (`bypassPermissions` libera tudo, por sua conta) |
| `ferramentasLiberadas` | terminal, arquivos, skills, subagentes, navegador, time | o que o maestro usa sem perguntar; o resto é bloqueado |
| `agentes.gpt.navegador` | `true` | dá ao GPT um Chrome isolado (chrome-devtools-mcp) |
| `tempoMaxExecucao` / `tempoMaxDelegacao` | 90 / 30 min | limites de tempo |
| `coordenador` | `claude` | quem planeja e grava a entrega (precisa poder gravar arquivos: use `claude`) |
| `revisor` | `gpt` | quem faz a revisão final |
| `rodadasDeDebate` | `1` | quantas vezes o time se questiona (cada rodada = 1 fala de cada) |
| `revisaoFinal` | `true` | liga ou desliga a revisão final |
| `agentes.<id>.ativo` | `true` | tira uma IA do time |
| `agentes.<id>.papel` | — | a personalidade e a função de cada uma (é o que mais muda o resultado) |
| `agentes.<id>.modelo` | `null` | força um modelo (`sonnet`, `opus`, `gpt-5`…); `null` = o padrão da sua conta |
| `porta` | `4747` | porta da tela |

O texto que cada IA recebe fica em [`src/prompts.mjs`](src/prompts.mjs): mude o tom do time ali.

## 🛟 Redundância

O Muse é o integrante mais frágil, porque depende de uma aba do navegador. Por isso o conector vai atrás dele sozinho:

| Se… | O time… |
|---|---|
| o Chrome está fechado ou a conexão caiu | abre o Chrome direto no muse.ai e reconecta (até 40 s) |
| a aba do Muse foi fechada | abre a aba de novo |
| a página carregou sem a caixa de mensagem | recarrega; se continuar, traz a aba para frente e espera você logar (até 3 min) |
| a aba caiu **no meio da resposta** | reabre e **retoma a mesma resposta** pela marca `#time-…`, sem mandar a pergunta de novo |
| a mensagem não apareceu na conversa | envia de novo |

Cada mensagem tem até 3 tentativas, e tudo o que o conector faz aparece no terminal da tela ("aba do Muse fechada: abrindo de novo"). Se mesmo assim uma IA cair numa fase, a mesa procura por ela no começo de **cada fase seguinte**: o Muse é buscado no navegador e Claude/GPT voltam se a conta continuar logada. Quando uma IA volta, aparece "voltou ao time" na conversa. Os tempos ficam em `AJUSTES`, em `src/agentes/muse.mjs`.

Para ver a redundância funcionando no seu Chrome:

```bash
node test/manual/redundancia-muse.mjs antes     # fecha a aba do Muse e pergunta
node test/manual/redundancia-muse.mjs durante   # fecha a aba quando ele começa a responder
```

## 🏗️ Arquitetura

```
time-ia/
├── bin/time-ia.mjs        comando: abre a tela, envia tarefa, verifica contas, atualiza
├── src/
│   ├── anexos.mjs         anexos do painel e mídias do Muse gravados no disco
│   ├── atualizar.mjs      atualização automática ao abrir (git pull só para a frente)
│   ├── orquestra.mjs      modo Executar: o maestro + o atendente das chamadas entre IAs
│   ├── mcp-time.mjs       MCP "time" (stdio): pedir_ao_gpt, perguntar_ao_muse, perguntar_ao_claude, etapa, recados
│   ├── mesa.mjs           modo Debater: plano → contribuições → debate → entrega → revisão
│   ├── prompts.mjs        tudo o que as IAs leem
│   ├── servidor.mjs       HTTP local + eventos ao vivo (SSE) + verificação das contas
│   └── agentes/
│       ├── claude.mjs     claude -p em streaming (stream-json)
│       ├── gpt.mjs        codex exec --json, sandbox só-leitura
│       ├── muse.mjs       Chrome do usuário via DevTools (puppeteer-core)
│       └── processo.mjs   roda CLI, lê JSONL, remove chaves de API, acha o .exe/.js no Windows
├── instalar/
│   ├── skills.mjs         instala o pacote de skills (clona de cada autor e liga)
│   ├── mcps.mjs           liga chrome-devtools e chrome-meu no Claude Code
│   └── pacote-de-skills.json  a lista de skills, repositórios e licenças
├── skills/time-ia/        a skill que ensina o Claude Code a usar o time
├── INSTALAR.md            roteiro de instalação para o Claude Code seguir
├── public/index.html      a tela (um arquivo, sem build)
├── test/                  node:test
└── trabalho/              saída de cada tarefa (fora do git)
```

Uma dependência só (`puppeteer-core`, para falar com o Chrome). Sem framework, sem build.

## 🧠 Decisões

**Por que CLIs oficiais e não API?** Porque assim cada pessoa usa a assinatura que já paga. O orquestrador ainda **remove `ANTHROPIC_API_KEY` e `OPENAI_API_KEY` do ambiente** antes de chamar as CLIs; sem isso, quem tem uma chave exportada no terminal pagaria por uso sem perceber.

**Por que o Muse vai pelo navegador?** O Muse não tem API nem CLI. A automação digita na sua aba logada e espera a resposta parar de crescer por 7 s. Cada mensagem leva uma marca (`#time-xxxx`), para o conector achar a resposta certa mesmo se o Muse mandar outras notificações na mesma conversa.

**Por que o Claude é o maestro?** Porque o Claude Code carrega as suas skills, os seus MCPs e os subagentes, e grava a entrega. O GPT edita o projeto só quando o maestro pede (`pode_editar`), em arquivos combinados, para os dois não colidirem.

**Por que um MCP e não o servidor chamando as IAs em sequência?** Porque assim quem decide quando pedir ajuda é a própria IA, no meio do trabalho, do mesmo jeito que ela decide ler um arquivo. O MCP só repassa ao servidor local, que mantém uma fila única para o Muse e mostra tudo na tela.

**Por que `default_tools_approval_mode = "approve"` no Codex?** No `codex exec` não existe humano para aprovar. Sem essa chave, o Codex recusa as ferramentas do MCP.

**Por que um debate e não uma conversa livre?** Conversa livre entre IAs gira em círculos e gasta limite. Fases fixas, com uma pergunta clara por fase ("qual o ponto mais fraco e como corrigir"), dão crítica útil e um fim previsível.

## 🩺 Problemas comuns

| Sintoma | Causa | Solução |
|---|---|---|
| `❌ Muse  ligue chrome://inspect…` | depuração remota desligada | ligue em `chrome://inspect/#remote-debugging` e reabra o Chrome |
| Muse "não respondeu a tempo" | o Muse pediu aprovação de uma ação (não dá para reabrir isso sozinho), ou a tela dele mudou | olhe a aba do Muse; se a Meta mudou o layout, ajuste `SELETORES` em `src/agentes/muse.mjs` |
| `❌ GPT  rode: codex login` | sem login | `codex login` |
| Claude cobrando por API | chave exportada no terminal | o time já remove a chave; confira com `time-ia verificar` (deve mostrar o seu plano) |
| porta 4747 ocupada | outro programa | mude `porta` no `time.config.local.json` |
| "Há uma versão nova, mas você alterou arquivos" | você editou algum arquivo do Time de IA | guarde as mudanças (`git stash`) e rode `time-ia atualizar` |
| Muse gerou imagem e não achei o arquivo | o download foi bloqueado | o link da mídia fica na resposta; o arquivo normal fica em `trabalho/<tarefa>/midia/` |

## ⚠️ Limites e termos de uso

- Cada tarefa custa de 8 a 10 falas (umas 4 do Claude, 3 do GPT, 2 do Muse) e sai dos limites do seu plano.
- **Use com as suas próprias contas, para o seu próprio trabalho.** Não revenda acesso às contas nem rode o time para terceiros a partir da sua assinatura.
- Automatizar a interface web do Muse pode esbarrar nos termos da Meta: use com moderação e por sua conta. Se preferir, desligue o Muse (`"muse": {"ativo": false}`) e o time segue com Claude + GPT.

## 🙏 Créditos

- **Criação:** João Paulo — [@joaopaulobes](https://instagram.com/joaopaulobes)
- Claude Code (Anthropic), Codex CLI (OpenAI), Muse (Meta) e [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp).
- Os autores das skills listadas em [Pacote de skills](#-pacote-de-skills).

## 📄 Licença

MIT © João Paulo (@joaopaulobes). Veja [LICENSE](LICENSE).
