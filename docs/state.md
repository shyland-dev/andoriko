# Estado do trabalho

> Sobrescrever a cada etapa. Serve para qualquer pessoa retomar.

- **Fase atual:** [F1](fases/F1-fundacao.md), PR 5a (`feature/f1-totp-e-recuperacao`).
- **Feito:** F0, PRs 1 a 4 e identidade visual. No PR 5a: TOTP, códigos e chave de recuperação, e página de segurança.
- **Próximo passo:** PR 5b (`feature/f1-passkey`): cadastrar, usar e remover passkeys. A recuperação da conta também precisa removê-las.
- **Para o PR 6:** confirmar a identidade sem sair, no lugar do aviso para entrar de novo.
- **Para o PR 7:** a CLI precisa gravar `APP_URL`, `SETUP_CODE` (20 a 64 letras e números), `ENCRYPTION_KEY` (32 bytes em base64) e os ids do D1 e do R2, que não ficam no repositório.
