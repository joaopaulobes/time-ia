# Novidades do Time de IA

## 1.1.1 — 21/12/2026

- **Porta ocupada não engana mais o time:** se outro programa estiver usando a porta 4747, o `time-ia` percebe que não é ele e abre na próxima porta livre (4748, 4749…). Antes, a tarefa ia parar no outro programa e nada acontecia na tela.

## 1.1.0 — 20/12/2026

- **Atualização automática:** ao abrir, o `time-ia` confere o repositório oficial e se atualiza sozinho, mostrando o que mudou. Seu trabalho (`trabalho/`, `time.config.local.json`) nunca é tocado. Comando manual: `time-ia atualizar`.
- **Anexos no painel:** clipe 📎, colar (Ctrl/Cmd+V) ou arrastar imagens e arquivos. O Claude abre e lê; o GPT recebe as imagens direto.
- **Mídia do Muse no disco:** imagem ou vídeo gerado pelo Muse é baixado para `trabalho/<tarefa>/midia/`. Antes, uma resposta só com mídia fazia o time esperar até estourar o tempo.
- **Conversa entre as IAs mais estável:** uma falha no começo de uma chamada ganha nova tentativa automática, e o envio ao Muse não duplica mais a mensagem.
- **Entrega sempre em arquivo:** o maestro grava tudo o que o time produz na pasta e lista os caminhos no `entrega.md`.

## 1.0.0 — 11/12/2026

- Primeira versão: Claude, GPT e Muse trabalhando juntos nas contas do dono, modos Executar e Debater, painel ao vivo e pacote de skills.
