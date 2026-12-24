# ADR 0004: Identidade visual

- **Estado:** aceito
- **Data:** 2026-12-24

## Contexto

O nome lembra "andorinha", ave que viaja longe e volta ao mesmo lugar. A identidade parte dela e do correio aéreo, sem repetir o violeta e a fonte mono do Design System.

## Decisão

- **Azul** do dorso da andorinha como cor primária, com neutros puxados para o mesmo tom.
- **Terracota** da garganta como destaque, em pouca quantidade. Não indica erro nem aviso: esses continuam com as cores semânticas da lib.
- **Faixa de envelope aéreo**, em azul e terracota, como assinatura.
- **Logo:** um envelope cuja aba é uma andorinha em mergulho.
- **M PLUS 1** na interface. Entre as fontes comparadas, foi a que melhor separou `l`, `1` e `I`, o que ajuda a notar um endereço falso. É variável, cobre o português e tem licença OFL 1.1. A JetBrains Mono fica só em código.

A marca sobrescreve as escalas `--shy-primary-*` e `--shy-neutral-*`, e os componentes da lib não mudam.

## Consequências

- O contraste WCAG AA dos dois temas é conferido em teste.
- A fonte é servida pelo Worker, só com os subconjuntos latinos. Outros alfabetos usam a fonte do sistema.
- As licenças das fontes são publicadas junto com a interface, em `/licenses/`.
