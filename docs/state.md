# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F1](fases/F1-fundacao.md), PR 6 (`feature/f1-conta-e-sessoes`).
- **Feito:** F0, PRs 1 a 5b e identidade visual. No PR 6: perfil, troca de senha, sessões ativas, sair de uma ou de todas as outras, e confirmação de identidade sem sair.
- **Próximo passo:** PR 7 (`feature/f1-cli`): a CLI cria os recursos, grava os secrets, aplica as migrations e publica. Rodar duas vezes não pode duplicar nada. Inclui o guia de instalação.
- **A CLI precisa gravar:** `APP_URL`, `SETUP_CODE` (20 a 64 letras e números), `ENCRYPTION_KEY` (32 bytes em base64) e os ids do D1 e do R2, que não ficam no repositório. Avisar que trocar o domínio de `APP_URL` invalida as passkeys.
- **Depois do PR 7:** gate da F1. O dono instala do zero e testa no celular e no desktop.
