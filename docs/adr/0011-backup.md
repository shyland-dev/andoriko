# 0011: Backup

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

O D1 já volta no tempo por 30 dias, mas só dentro da mesma conta e sem os arquivos do R2. Falta uma cópia que possa ser conferida, baixada e restaurada em outro lugar. Um Worker tem 128 MB de memória e 30 segundos de CPU, então nada pode ser lido de uma vez.

## Decisão

- A cópia fica em um bucket próprio, `andoriko-backup`, e anda em passos por uma fila própria, um de cada vez. O ponto em que ela está fica no D1, e um aviso repetido não refaz nada.
- O banco sai em partes: uma linha JSON por registro, em gzip, com o SHA-256 de cada parte. Cada mensagem vai no mesmo lote que os destinatários, os anexos e o envio dela. O resto do banco vem depois, e os arquivos por último.
- Um original ou anexo é copiado uma vez, para `files/`, e as cópias seguintes só o citam. O R2 confere o MD5 ao gravar.
- **Só existe `manifest.json` em uma cópia terminada e conferida.** A conferência lê de novo cada parte e compara a lista de arquivos do bucket com a esperada. O que estiver diferente ou faltando é contado, a cópia falha, e a seguinte leva o arquivo de novo.
- Há uma cópia por dia, guardada por 7 dias, e a última boa nunca é apagada. Se uma falha, o Andoriko tenta de novo em 6 horas.
- Ficam de fora as sessões, os convites, os links, a busca, que é refeita, e tudo o que não abre sem a `ENCRYPTION_KEY`: credenciais de envio, token do Cloudflare e verificação em duas etapas. Uma tabela nova sem decisão sobre isso quebra o teste.

## Consequências

- As partes são lidas em momentos diferentes. Uma mensagem apagada para sempre durante a cópia pode ficar sem o original, e a restauração descarta as ligações quebradas.
- Uma mensagem apagada para sempre continua nas cópias por até 7 dias.
- O backup leva os hashes das senhas e todas as mensagens sem cifra. Quem alcança o bucket lê tudo, como já acontece com o bucket dos originais.
- Perder a conta do Cloudflare perde as cópias. Só a baixada protege disso ([ADR 0012](0012-restaurar-backup.md)).
