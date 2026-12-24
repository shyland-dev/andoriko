# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F1](fases/F1-fundacao.md), PR 5b (`feature/f1-passkey`).
- **Feito:** F0, PRs 1 a 5a e identidade visual. No PR 5b: cadastrar, usar e remover passkeys. A entrada funciona pelos três caminhos: passkey, senha e senha com TOTP.
- **Próximo passo:** PR 6 (`feature/f1-conta-e-sessoes`): perfil, sessões ativas e sair de uma ou de todas. Também confirmar a identidade sem sair, no lugar do aviso para entrar de novo.
- **Para o PR 7:** a CLI precisa gravar `APP_URL`, `SETUP_CODE` (20 a 64 letras e números), `ENCRYPTION_KEY` (32 bytes em base64) e os ids do D1 e do R2, que não ficam no repositório. Avisar que trocar o domínio de `APP_URL` invalida as passkeys.
