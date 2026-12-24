-- Separa quem enviou de quem recebeu, para a busca poder pedir um ou outro. O índice é refeito.
DROP TABLE `message_search`;
--> statement-breakpoint
CREATE VIRTUAL TABLE `message_search` USING fts5(
	subject, sender, recipients, body, files,
	content='', contentless_delete=1,
	tokenize='unicode61 remove_diacritics 2', prefix='2 3'
);
--> statement-breakpoint
INSERT INTO `message_search` (rowid, subject, sender, recipients, body, files)
SELECT m.seq, m.subject,
	concat_ws(' ', m.from_name, m.from_address, (
		SELECT group_concat(r.name || ' ' || r.address, ' ') FROM `message_recipients` r
		WHERE r.message_id = m.id AND r.kind = 'reply_to'
	)),
	coalesce((
		SELECT group_concat(r.name || ' ' || r.address, ' ') FROM `message_recipients` r
		WHERE r.message_id = m.id AND r.kind <> 'reply_to'
	), ''),
	m.text,
	coalesce((
		SELECT group_concat(a.file_name, ' ') FROM `attachments` a WHERE a.message_id = m.id
	), '')
FROM `messages` m;
