-- Só guarda o índice: o texto já está em `messages`, ligado pelo número da linha.
CREATE VIRTUAL TABLE `message_search` USING fts5(
	subject, people, body, files,
	content='', contentless_delete=1,
	tokenize='unicode61 remove_diacritics 2', prefix='2 3'
);
--> statement-breakpoint
CREATE TRIGGER `messages_after_delete` AFTER DELETE ON `messages` BEGIN
	DELETE FROM `message_search` WHERE rowid = old.seq;
END;
