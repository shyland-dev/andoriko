# 0012: Baixar e restaurar um backup

- **Status:** aceito
- **Data:** 2026-12-25

## Contexto

A cópia no R2 não protege da perda da conta ([ADR 0011](0011-backup.md)). Ela precisa sair da conta e voltar em outra, sem ferramenta extra. O Worker não consegue ler um arquivo de vários GB em um pedido só.

## Decisão

- O arquivo é um `.tar` comum: `parts/`, `files/` e, por último, `manifest.json`. O Worker o monta enquanto envia. Um download cortado fica sem o manifesto e é recusado.
- Só o dono baixa, com a identidade confirmada nos últimos 15 minutos, e o download fica em **Atividades**.
- Quem restaura é a CLI. Ela confere o SHA-256 das partes e o MD5 dos arquivos antes do primeiro pedido, e depois envia uma parte ou um arquivo por vez. O que falha por rede é repetido.
- O Worker só aceita a restauração em um banco sem contas, caixas e mensagens, com o código de configuração, o mesmo formato e a mesma última migration. O código vira um token que vale só para essa restauração.
- Gravar é sempre `INSERT OR IGNORE`, então repetir não duplica. Rodar o comando de novo com o mesmo arquivo continua, e outro arquivo é recusado.
- Só entram as tabelas que uma cópia tem, e os nomes das colunas vêm do banco, nunca do arquivo.
- Enquanto a restauração anda, ninguém cria a primeira conta, e o cron espera por até 24 horas: ele apagaria arquivos cujo registro ainda não chegou.

## Consequências

- Uma cópia antiga exige instalar o código da mesma versão antes de atualizar. Converter entre versões exigiria manter esse código para sempre.
- O que aponta para algo que não veio é descartado, e a CLI diz quantas mensagens foram.
- As agendadas voltam como não enviadas: a instalação antiga pode ainda existir e enviá-las.
- O arquivo não é cifrado. A tela avisa que ele tem todas as mensagens.
- Uma restauração abandonada bloqueia a primeira conta até ser concluída com o mesmo arquivo. A saída é instalar de novo com outro nome.
