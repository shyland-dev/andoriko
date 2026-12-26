# ADR 0001: licença e origem do código

- **Estado:** aceito
- **Data:** 2026-12-22

## Decisão

O projeto é MIT, copyright SHYLAND DEV LTDA, e todo o código é original.

- A implementação parte destes documentos, das RFCs e da documentação oficial do Cloudflare e das dependências.
- Não copiar nem adaptar código, textos, telas, ícones ou schemas de outros produtos.
- Se entrar código de terceiros com licença compatível, o aviso de copyright vai para `THIRD-PARTY-NOTICES.md`.
- Dependências permitidas: MIT, MIT-0, ISC, BSD, Apache-2.0 e, para fontes, OFL-1.1. Em licença dupla, vale a permitida. O CI barra GPL, AGPL e licença ausente.
- Só em ferramentas de desenvolvimento, que não são distribuídas com o produto, também valem MPL-2.0, BlueOak-1.0.0, CC0-1.0, CC-BY-4.0 e PSF-2.0. Elas chegam pelas ferramentas de build, lint e teste.

## Consequências

Qualquer pessoa pode usar, mudar e vender. Em troca, algumas partes levam mais tempo por não reaproveitar código pronto.
