export type DemoLocale = 'pt-BR' | 'en';
export type DemoMailbox = 'personal' | 'shop';

export interface DemoMail {
  mailbox: DemoMailbox;
  /** O original, como viria de um arquivo `.eml`. */
  raw: string;
}

/** Quem usa a demonstração. Os domínios são reservados: nenhum recebe e-mail de verdade. */
export const DEMO_ADDRESSES: Record<DemoMailbox, string> = {
  personal: 'ana@example.com',
  shop: 'contato@example.org',
};
const NAMES: Record<DemoMailbox, string> = { personal: 'Ana Prado', shop: 'Ateliê Andorinha' };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Text = readonly [portuguese: string, english: string];

interface Attachment {
  name: string;
  type: string;
  content: string;
}

interface Item {
  id: string;
  mailbox: DemoMailbox;
  /** Vazio: a mensagem é de quem usa a caixa. */
  from?: readonly [name: string, address: string];
  to?: string;
  /** Há quanto tempo chegou. */
  age: number;
  labels: string;
  subject: Text;
  text: Text;
  html?: Text;
  attachments?: readonly Attachment[];
  replyTo?: string;
}

const LIA = ['Lia Moura', 'lia@example.net'] as const;
const RUI = ['Rui Tavares', 'rui@example.net'] as const;
const BEA = ['Beatriz Nunes', 'beatriz@example.net'] as const;

const ORDERS = 'pedido,quantidade,valor\n1041,2,180.00\n1042,1,95.00\n1043,3,240.00\n';

const ITEMS: readonly Item[] = [
  {
    id: 'boas-vindas',
    mailbox: 'personal',
    from: ['Andoriko', 'demo@example.net'],
    age: 4 * MINUTE,
    labels: 'Inbox,Unread,Starred',
    subject: ['Comece por aqui', 'Start here'],
    text: [
      'Esta é uma demonstração, com pessoas e mensagens inventadas. Ela roda só no seu computador, e nenhum e-mail sai dele.\n\nPara experimentar:\n\n- responda a uma mensagem e use Desfazer nos primeiros 10 segundos;\n- aperte Ctrl+K para abrir os comandos;\n- busque por "orçamento";\n- crie um filtro e veja a prévia;\n- troque o tema em Aparência.\n\nAo encerrar o comando no terminal, tudo é apagado.',
      'This is a demo, with made-up people and messages. It runs only on your computer, and no email leaves it.\n\nThings to try:\n\n- reply to a message and use Undo in the first 10 seconds;\n- press Ctrl+K to open the commands;\n- search for "quote";\n- create a filter and check its preview;\n- change the theme in Appearance.\n\nWhen you stop the command in the terminal, everything is deleted.',
    ],
  },
  {
    id: 'viagem-1',
    mailbox: 'personal',
    from: LIA,
    age: 2 * DAY + 3 * HOUR,
    labels: 'Inbox',
    subject: ['Viagem de março', 'Trip in March'],
    text: [
      'Oi, Ana!\n\nAchei uma casa perto da praia para o feriado. Cabem seis pessoas e aceita cachorro. Você consegue ir na sexta à noite ou só no sábado?\n\nBeijo,\nLia',
      'Hi Ana!\n\nI found a house near the beach for the holiday. It fits six people and takes dogs. Can you go on Friday night, or only on Saturday?\n\nLove,\nLia',
    ],
  },
  {
    id: 'viagem-2',
    mailbox: 'personal',
    to: 'lia@example.net',
    age: DAY + 20 * HOUR,
    labels: 'Sent',
    replyTo: 'viagem-1',
    subject: ['Re: Viagem de março', 'Re: Trip in March'],
    text: [
      'Consigo na sexta, saindo às 19h. Levo o Bidu e a caixa de som. Quanto fica para cada um?',
      'Friday works, leaving at 7 pm. I will bring Bidu and the speaker. How much is it for each of us?',
    ],
  },
  {
    id: 'viagem-3',
    mailbox: 'personal',
    from: LIA,
    age: 50 * MINUTE,
    labels: 'Inbox,Unread',
    replyTo: 'viagem-2',
    subject: ['Re: Viagem de março', 'Re: Trip in March'],
    text: [
      'Perfeito! Fica 210 para cada um, com a limpeza. Reservo hoje à noite, se todo mundo concordar.',
      'Perfect! It is 210 each, cleaning included. I will book it tonight if everyone agrees.',
    ],
  },
  {
    id: 'revista',
    mailbox: 'personal',
    from: ['Revista Quintal', 'cartas@example.net'],
    age: 7 * HOUR,
    labels: 'Inbox,Unread',
    subject: ['Cinco plantas para a sombra', 'Five plants for the shade'],
    text: [
      'Zamioculca, jiboia, samambaia, lírio-da-paz e maranta.',
      'ZZ plant, pothos, fern, peace lily and prayer plant.',
    ],
    html: [
      '<div style="font-family:Georgia,serif;max-width:560px;margin:auto"><h1 style="color:#2f6b4f">Cinco plantas para a sombra</h1><p>Pouca luz não é problema para estas cinco:</p><ol><li>Zamioculca</li><li>Jiboia</li><li>Samambaia</li><li>Lírio-da-paz</li><li>Maranta</li></ol><p style="background:#eef5f0;padding:16px">Dica: regue só quando a terra estiver seca ao toque.</p></div>',
      '<div style="font-family:Georgia,serif;max-width:560px;margin:auto"><h1 style="color:#2f6b4f">Five plants for the shade</h1><p>Low light is no problem for these five:</p><ol><li>ZZ plant</li><li>Pothos</li><li>Fern</li><li>Peace lily</li><li>Prayer plant</li></ol><p style="background:#eef5f0;padding:16px">Tip: water only when the soil is dry to the touch.</p></div>',
    ],
  },
  {
    id: 'consulta',
    mailbox: 'personal',
    from: ['Clínica Sorriso', 'agenda@example.net'],
    age: DAY + 2 * HOUR,
    labels: 'Inbox,Starred',
    subject: ['Sua consulta de quinta', 'Your appointment on Thursday'],
    text: [
      'Olá, Ana. Sua consulta é na quinta, às 14h30. Para remarcar, responda a esta mensagem.',
      'Hello, Ana. Your appointment is on Thursday at 2:30 pm. To reschedule, reply to this message.',
    ],
  },
  {
    id: 'receita',
    mailbox: 'personal',
    from: RUI,
    age: 9 * DAY,
    labels: 'Archived',
    subject: ['A receita do pão', 'The bread recipe'],
    text: [
      '500 g de farinha, 350 ml de água, 10 g de sal e 3 g de fermento. Descansa a noite toda e vai ao forno bem quente por 40 minutos.',
      '500 g of flour, 350 ml of water, 10 g of salt and 3 g of yeast. Rest it overnight and bake in a very hot oven for 40 minutes.',
    ],
  },
  {
    id: 'premio',
    mailbox: 'personal',
    from: ['Central de Prêmios', 'premio@example.net'],
    age: 5 * HOUR,
    labels: 'Spam,Unread',
    subject: ['VOCÊ GANHOU!!!', 'YOU WON!!!'],
    text: ['Clique agora para receber o seu prêmio.', 'Click now to claim your prize.'],
  },
  {
    id: 'orcamento-1',
    mailbox: 'shop',
    from: BEA,
    age: DAY + 5 * HOUR,
    labels: 'Inbox',
    subject: ['Orçamento de 40 cadernos', 'Quote for 40 notebooks'],
    text: [
      'Boa tarde!\n\nPreciso de 40 cadernos costurados à mão para um evento no dia 20. Vocês fazem com o nome de cada convidado na capa?\n\nObrigada,\nBeatriz',
      'Good afternoon!\n\nI need 40 hand-sewn notebooks for an event on the 20th. Can you put the name of each guest on the cover?\n\nThank you,\nBeatriz',
    ],
  },
  {
    id: 'orcamento-2',
    mailbox: 'shop',
    to: 'beatriz@example.net',
    age: DAY + 3 * HOUR,
    labels: 'Sent',
    replyTo: 'orcamento-1',
    subject: ['Re: Orçamento de 40 cadernos', 'Re: Quote for 40 notebooks'],
    text: [
      'Oi, Beatriz! Fazemos, sim. Com o nome na capa, cada um sai por 45, e os 40 ficam prontos em 10 dias. Pode mandar a lista de nomes?',
      'Hi, Beatriz! Yes, we can. With the name on the cover, each one is 45, and all 40 are ready in 10 days. Could you send the list of names?',
    ],
  },
  {
    id: 'orcamento-3',
    mailbox: 'shop',
    from: BEA,
    age: 25 * MINUTE,
    labels: 'Inbox,Unread',
    replyTo: 'orcamento-2',
    subject: ['Re: Orçamento de 40 cadernos', 'Re: Quote for 40 notebooks'],
    text: ['Fechado! A lista está em anexo.', 'Deal! The list is attached.'],
    attachments: [
      { name: 'convidados.csv', type: 'text/csv', content: 'nome\nAlice\nBruno\nCarla\nDavi\n' },
    ],
  },
  {
    id: 'pedidos',
    mailbox: 'shop',
    from: ['Loja da Praça', 'pedidos@example.net'],
    age: 3 * DAY,
    labels: 'Inbox',
    subject: ['Pedidos da semana', 'Orders of the week'],
    text: [
      'Segue a planilha com os três pedidos da semana.',
      'Here is the spreadsheet with the three orders of the week.',
    ],
    attachments: [{ name: 'pedidos.csv', type: 'text/csv', content: ORDERS }],
  },
];

const encode = (text: string) => Buffer.from(text).toString('base64');
/** Quebra em linhas de 76, como o formato pede. */
const encodeBody = (text: string) => encode(text).replace(/.{76}/g, '$&\r\n');
const word = (text: string) => `=?utf-8?B?${encode(text)}?=`;
const idOf = (id: string) => `<${id}@example.net>`;

const part = (type: string, content: string, extra: readonly string[] = []) =>
  [
    `Content-Type: ${type}`,
    'Content-Transfer-Encoding: base64',
    ...extra,
    '',
    encodeBody(content),
  ].join('\r\n');

function multipart(kind: 'alternative' | 'mixed', parts: readonly string[]): string {
  if (parts.length === 1) return parts.join('');
  const boundary = `andoriko-${kind}`;
  return [
    `Content-Type: multipart/${kind}; boundary="${boundary}"`,
    '',
    ...parts.map((content) => `--${boundary}\r\n${content}`),
    `--${boundary}--`,
  ].join('\r\n');
}

/** As respostas citam o que veio antes, como um programa de e-mail faria. */
function referencesOf(item: Item): string[] {
  const previous = ITEMS.find(({ id }) => id === item.replyTo);
  return previous === undefined ? [] : [...referencesOf(previous), idOf(previous.id)];
}

function write(item: Item, now: number, language: 0 | 1): string {
  const own = DEMO_ADDRESSES[item.mailbox];
  const [name, address] = item.from ?? [NAMES[item.mailbox], own];
  const references = referencesOf(item);
  const body = multipart('alternative', [
    part('text/plain; charset=utf-8', item.text[language]),
    ...(item.html ? [part('text/html; charset=utf-8', item.html[language])] : []),
  ]);
  const attachments = (item.attachments ?? []).map((file) =>
    part(file.type, file.content, [`Content-Disposition: attachment; filename="${file.name}"`]),
  );
  return [
    `X-Gmail-Labels: ${item.labels}`,
    `From: ${word(name)} <${address}>`,
    `To: ${item.to ?? own}`,
    `Subject: ${word(item.subject[language])}`,
    `Date: ${new Date(now - item.age).toUTCString()}`,
    `Message-ID: ${idOf(item.id)}`,
    ...(references.length > 0
      ? [`In-Reply-To: ${references.at(-1) ?? ''}`, `References: ${references.join(' ')}`]
      : []),
    'MIME-Version: 1.0',
    multipart('mixed', [body, ...attachments]),
    '',
  ].join('\r\n');
}

/** As mensagens da demonstração, da mais antiga à mais nova, com datas contadas a partir de agora. */
export function writeDemoMail(locale: DemoLocale, now: number): DemoMail[] {
  const language = locale === 'pt-BR' ? 0 : 1;
  return ITEMS.toSorted((a, b) => b.age - a.age).map((item) => ({
    mailbox: item.mailbox,
    raw: write(item, now, language),
  }));
}
