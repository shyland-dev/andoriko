function conversations(count: number | 'all', one: string, many: string): string {
  if (count === 'all') return `Todas as ${many}`;
  return count === 1 ? one : `${count.toLocaleString('pt-BR')} ${many}`;
}

/** Textos em português. É a referência: os outros idiomas precisam ter as mesmas chaves. */
export const ptBr = {
  common: {
    retry: 'Tentar novamente',
    backHome: 'Voltar ao início',
    cancel: 'Cancelar',
    close: 'Fechar',
  },
  shell: {
    navigation: 'Menu',
    openNavigation: 'Abrir menu',
    closeNavigation: 'Fechar menu',
    skipToContent: 'Ir para o conteúdo',
  },
  inbox: {
    title: 'Caixa de entrada',
    emptyHeading: 'Tudo em dia',
    emptyDescription: 'As mensagens novas aparecem aqui.',
  },
  starred: {
    title: 'Com estrela',
    emptyHeading: 'Nenhuma conversa com estrela',
    emptyDescription: 'Marque com a estrela o que você quer achar depressa.',
  },
  sent: {
    title: 'Enviados',
    emptyHeading: 'Nada enviado ainda',
    emptyDescription: 'O que você enviar aparece aqui.',
  },
  scheduled: {
    title: 'Agendados',
    emptyHeading: 'Nada agendado',
    emptyDescription: 'O que você agendar espera aqui até a hora de sair.',
  },
  archive: {
    title: 'Arquivadas',
    emptyHeading: 'Nada arquivado',
    emptyDescription: 'O que você arquiva sai da entrada e fica guardado aqui.',
  },
  all: {
    title: 'Todos os e-mails',
    emptyHeading: 'Nenhuma mensagem ainda',
    emptyDescription:
      'Aqui aparecem as mensagens de todas as pastas, menos agendados, spam e lixeira.',
  },
  spam: {
    title: 'Spam',
    emptyHeading: 'Nenhum spam',
    emptyDescription: 'O que você ou o filtro marcar como spam vem para cá.',
  },
  trash: {
    title: 'Lixeira',
    emptyHeading: 'Lixeira vazia',
    emptyDescription: 'O que você excluir vem para cá e pode ser restaurado.',
  },
  mailboxes: {
    label: 'Caixas',
    all: 'Todas as caixas',
    noneHeading: 'Nenhuma caixa por aqui ainda',
    noneDescription: 'Quem administra cria as caixas e dá acesso em "Gerenciar caixas".',
    unread: (total: number) =>
      total === 1 ? '1 não lida' : `${total.toLocaleString('pt-BR')} não lidas`,
    problems: (total: number) =>
      total === 1 ? '1 com problema' : `${total.toLocaleString('pt-BR')} com problema`,
  },
  mailList: {
    label: (folder: string) => `Conversas em ${folder}`,
    loading: 'Carregando as conversas',
    loadingMore: 'Carregando mais conversas',
    moreFailed: 'Não foi possível carregar o restante.',
    failedHeading: 'Não foi possível carregar as conversas',
    failedDescription: 'O servidor não respondeu como esperado. Tente novamente.',
    offlineHeading: 'Sem conexão',
    offlineDescription: 'Verifique sua internet e tente novamente.',
    refresh: 'Atualizar',
    refreshFailed: 'Não foi possível atualizar. A lista pode estar desatualizada.',
    arrived: (total: number) =>
      total === 1 ? 'Chegou 1 conversa' : `Chegaram ${total.toString()} conversas`,
    onlyUnread: 'Só não lidas',
    noUnreadHeading: 'Nenhuma não lida',
    noUnreadDescription: 'Você já leu tudo o que está aqui.',
    showAll: 'Mostrar todas',
    unread: 'Não lida',
    attachments: 'Com anexos',
    messages: (total: number) => `${total.toString()} mensagens`,
    to: (people: string) => `Para: ${people}`,
    noSender: 'Remetente desconhecido',
    noSubject: 'Sem assunto',
    unreadable: 'Não foi possível ler esta mensagem.',
    star: 'Estrela',
    select: (subject: string) => `Selecionar ${subject}`,
    problem: { failed: 'Não saiu', unknown: 'Pode não ter saído', bounced: 'Não chegou' },
  },
  mailSearch: {
    label: 'Buscar e-mails',
    placeholder: 'Buscar, ou de:ana assunto:nota',
    action: 'Buscar',
    clear: 'Limpar busca',
    scope: 'Onde buscar',
    noneHeading: 'Nada encontrado',
    noneDescription:
      'Confira as palavras ou busque em todos os e-mails. Para achar pelo começo da palavra, use *, como em reun*.',
  },
  mailActions: {
    label: 'Ações',
    selectAll: 'Selecionar as conversas carregadas',
    selected: (total: number) =>
      total === 1 ? '1 selecionada' : `${total.toLocaleString('pt-BR')} selecionadas`,
    wholeSelected: 'Todas selecionadas',
    onlyLoaded: (total: number) =>
      `As ${total.toLocaleString('pt-BR')} conversas carregadas estão selecionadas.`,
    selectWhole: (folder: string) => `Selecionar tudo em ${folder}`,
    clear: 'Limpar seleção',
    more: 'Mais ações',
    read: 'Marcar como lida',
    unread: 'Marcar como não lida',
    archive: 'Arquivar',
    inbox: 'Mover para a entrada',
    notSpam: 'Não é spam',
    restore: 'Restaurar',
    spam: 'Marcar como spam',
    trash: 'Excluir',
  },
  mailDone: {
    undo: 'Desfazer',
    archive: (count: number | 'all') =>
      conversations(count, 'Conversa arquivada', 'conversas arquivadas'),
    inbox: (count: number | 'all') =>
      conversations(count, 'Conversa movida para a entrada', 'conversas movidas para a entrada'),
    spam: (count: number | 'all') =>
      conversations(count, 'Conversa marcada como spam', 'conversas marcadas como spam'),
    trash: (count: number | 'all') =>
      conversations(count, 'Conversa movida para a lixeira', 'conversas movidas para a lixeira'),
    read: (count: number | 'all') =>
      conversations(count, 'Conversa marcada como lida', 'conversas marcadas como lidas'),
    unread: (count: number | 'all') =>
      conversations(count, 'Conversa marcada como não lida', 'conversas marcadas como não lidas'),
    partial: 'Só uma parte das conversas mudou.',
    failed: 'Não foi possível concluir. Nada mudou.',
    undoFailed: 'Não foi possível desfazer tudo.',
  },
  drafts: {
    title: 'Rascunhos',
    emptyHeading: 'Nenhum rascunho',
    emptyDescription: 'O que você começar a escrever fica guardado aqui.',
    noRecipients: 'sem destinatário',
    noSubject: 'Sem assunto',
    failed: 'Não foi possível abrir os rascunhos.',
    discard: (subject: string) => `Excluir o rascunho: ${subject}`,
  },
  answers: {
    label: (person: string) => `Responder à mensagem de ${person}`,
    reply: 'Responder',
    replyAll: 'Responder a todos',
    forward: 'Encaminhar',
    failed: 'Não foi possível abrir a resposta. Verifique a conexão e tente novamente.',
    title: { reply: 'Resposta', forward: 'Encaminhamento' },
  },
  compose: {
    write: 'Escrever',
    title: 'Nova mensagem',
    from: 'De',
    to: 'Para',
    cc: 'Cc',
    bcc: 'Cco',
    addCc: 'Incluir Cc',
    addBcc: 'Incluir Cco (cópia oculta)',
    subject: 'Assunto',
    body: 'Mensagem',
    send: 'Enviar',
    discard: 'Excluir rascunho',
    close: 'Salvar e fechar',
    expand: 'Ocupar a tela inteira',
    shrink: 'Voltar ao tamanho menor',
    saving: 'Salvando',
    saved: 'Salvo',
    failed: 'Não salvo',
    closed: 'Rascunho salvo',
    discarded: 'Rascunho excluído',
    discardFailed: 'Não foi possível excluir o rascunho.',
    openFailed: 'Este rascunho não abriu. Ele pode ter sido enviado ou excluído.',
    loadFailed: 'Não foi possível abrir o editor. Recarregue a página.',
    sent: 'Mensagem enviada',
    undo: 'Desfazer',
    undone: 'Envio desfeito',
    scheduled: (moment: string) => `Agendada para ${moment}`,
    schedule: {
      action: 'Agendar envio',
      title: 'Agendar envio',
      tomorrow: (time: string) => `Amanhã, ${time}`,
      monday: (time: string) => `Segunda, ${time}`,
      time: 'Hora',
      previous: 'Mês anterior',
      next: 'Próximo mês',
      outOfRange: 'Escolha uma hora daqui para a frente, dentro de um ano.',
      confirm: 'Agendar',
    },
    undoLate: 'Não deu tempo de desfazer: a mensagem já saiu.',
    undoFailed: 'Não foi possível desfazer. Confira em Enviados se a mensagem saiu.',
    invalidAddress: 'Endereço incompleto ou inválido',
    removeRecipient: (person: string) => `Remover ${person}`,
    recipientsAdded: (people: string[]) => `Incluído: ${people.join(', ')}`,
    recipientRemoved: (person: string) => `Removido: ${person}`,
    conflict: {
      changed: 'Este rascunho foi alterado em outra aba. O que você escreveu aqui não foi salvo.',
      missing: 'Este rascunho foi enviado ou excluído em outra aba.',
    },
    signature: 'Assinatura',
    removeSignature: 'Tirar a assinatura desta mensagem',
    addSignature: 'Incluir assinatura',
    quote: {
      wrote: (date: string, person: string) => `Em ${date}, ${person} escreveu:`,
      forwarded: 'Mensagem encaminhada',
      from: 'De',
      date: 'Data',
      subject: 'Assunto',
      to: 'Para',
      cc: 'Cc',
      label: 'Texto citado',
      remove: 'Remover texto citado',
      remoteImages: 'As imagens de fora não aparecem aqui, mas vão na mensagem.',
      attachments: 'Anexos da mensagem original',
      removeAttachment: (name: string) => `Remover ${name}`,
    },
    files: {
      attach: 'Anexar arquivos',
      label: 'Anexos',
      unnamed: 'Arquivo sem nome',
      uploading: 'Enviando os anexos',
      attached: (count: number) =>
        count === 1 ? '1 arquivo anexado' : `${count.toString()} arquivos anexados`,
      failed: 'Não subiu',
      retry: (name: string) => `Tentar de novo: ${name}`,
      uploadFailed: (name: string) => `“${name}” não foi anexado. Abra o rascunho e tente de novo.`,
      removeFailed: (name: string) => `Não foi possível remover “${name}”.`,
      tooLarge: (names: string[]) =>
        `Não coube: ${names.join(', ')}. Um arquivo que vai como link pode ter até 95 MB.`,
      imageTooLarge: (names: string[]) =>
        `Não coube: ${names.join(', ')}. Os anexos e as imagens somam até 18 MB por mensagem.`,
      asLink: (days: number) => `vai como link, por ${days.toString()} dias`,
      heading: (date: string) => `Arquivos por link, disponíveis até ${date}:`,
      lost: 'Os anexos e as imagens saíram junto com o outro rascunho. Inclua-os de novo.',
    },
    suppressed: {
      title: 'Enviar mesmo assim?',
      bounced: (people: string[]) =>
        people.length === 1
          ? `Uma mensagem para ${people.join()} já foi devolvida: o endereço pode não existir mais.`
          : `Mensagens para ${people.join(', ')} já foram devolvidas: os endereços podem não existir mais.`,
      complained: (people: string[]) =>
        people.length === 1
          ? `${people.join()} já marcou uma mensagem sua como spam.`
          : `${people.join(', ')} já marcaram mensagens suas como spam.`,
      risk: 'Insistir pode levar os próximos e-mails do seu domínio para o spam.',
      confirm: 'Enviar',
      cancel: 'Voltar',
    },
    keepMine: 'Salvar o meu como novo',
    useOther: 'Ver a outra versão',
    errors: {
      noRecipients: 'Inclua ao menos um destinatário.',
      invalidRecipients: 'Corrija os destinatários marcados antes de enviar.',
      tooManyRecipients: 'São no máximo 50 destinatários por mensagem.',
      senderNotAllowed: 'Você não pode enviar por este endereço. Escolha outro.',
      tooLarge: 'A mensagem passa de 18 MB. Remova algum anexo ou o texto citado.',
      attachmentMissing: 'Um dos anexos não está mais disponível. Remova-o para enviar.',
      uploading: 'Os anexos ainda estão subindo. Envie quando terminarem.',
      uploadFailed: 'Um arquivo não subiu. Tente de novo ou remova-o para enviar.',
      sourceMissing:
        'A mensagem original não está mais disponível. Remova o texto citado e os anexos dela para enviar.',
      invalidSendTime: 'Esta hora já passou. Escolha outra.',
      unknown: 'Não foi possível enviar. O texto continua aqui: tente novamente.',
    },
  },
  editor: {
    tools: 'Formatação',
    strong: 'Negrito',
    em: 'Itálico',
    underline: 'Sublinhado',
    strike: 'Riscado',
    bullet_list: 'Lista',
    ordered_list: 'Lista numerada',
    blockquote: 'Citação',
    link: 'Incluir link',
    unlink: 'Remover link',
    image: 'Incluir imagem',
    imageDescription: 'Descrição da imagem, para quem não a vê',
    linkAddress: 'Endereço do link',
    addLink: 'Incluir',
    linkInvalid: 'Escreva um endereço completo, como exemplo.com.',
  },
  commands: {
    title: 'Comandos',
    placeholder: 'O que você quer fazer?',
    empty: 'Nenhum comando encontrado',
    goTo: 'Ir para',
    settings: 'Configurações',
    mail: 'E-mail',
    search: 'Buscar e-mails',
    next: 'Próxima conversa',
    previous: 'Conversa anterior',
  },
  conversation: {
    label: 'Conversa',
    loading: 'Abrindo a conversa',
    failedHeading: 'Não foi possível abrir a conversa',
    failedDescription: 'Verifique sua conexão e tente novamente.',
    missingHeading: 'Conversa não encontrada',
    missingDescription: 'Ela pode ter sido removida.',
    close: 'Fechar conversa',
    listWidth: 'Largura da lista',
    truncated: 'Esta conversa é longa: as mensagens mais antigas não aparecem aqui.',
  },
  message: {
    isNew: 'Nova',
    to: (people: string) => `para ${people}`,
    noRecipients: 'sem destinatário informado',
    loading: 'Carregando a mensagem',
    failed: 'Não foi possível carregar a mensagem.',
    content: (subject: string) => `Mensagem: ${subject}`,
    empty: 'Esta mensagem não tem texto.',
    unreadable:
      'Não foi possível ler esta mensagem. Baixe o original para abrir em outro programa.',
    truncated: 'A mensagem é grande demais, e falta uma parte. O original está completo.',
    showQuote: 'Mostrar texto citado',
    hideQuote: 'Ocultar texto citado',
    showDetails: 'Detalhes',
    from: 'De',
    toLabel: 'Para',
    cc: 'Cc',
    bcc: 'Cco',
    replyTo: 'Responder para',
    sentAt: 'Enviada em',
    receivedAt: 'Recebida em',
    size: 'Tamanho',
    downloadOriginal: 'Baixar original',
    verified: 'Verificado',
    verifiedHint: 'O domínio confirma que enviou esta mensagem.',
    unverified: 'Não verificado',
    unverifiedHint: 'O domínio não permite confirmar quem enviou.',
    failedCheck:
      'Esta mensagem pode ser falsa: o domínio diz que não foi ele quem enviou. Não abra links nem anexos sem confirmar com a pessoa.',
    checks: { pass: 'aprovado', fail: 'reprovado', none: 'sem resultado' },
  },
  sending: {
    pending: 'Enviando',
    retrying: 'Ainda não saiu. Vamos tentar de novo.',
    unknown:
      'Não sabemos se esta mensagem saiu. Confirme com quem ia receber antes de enviar outra vez.',
    scheduled: (moment: string) => `Sai em ${moment}.`,
    now: 'Enviar agora',
    again: 'Enviar de novo',
    edit: 'Editar',
    cancel: 'Cancelar e editar',
    requested: 'Enviando a mensagem',
    requestFailed: 'Não foi possível enviar. Tente novamente.',
    alreadySent: 'A mensagem já saiu.',
    editFailed: 'Não foi possível abrir a mensagem para editar. Tente novamente.',
    failed: {
      sender_not_configured:
        'Não foi enviada: o domínio do seu endereço não está pronto para envio.',
      credential_refused:
        'Não foi enviada: o provedor recusou a chave ou a senha. Confira nos ajustes de envio.',
      recipient_refused: 'Não foi enviada: um dos destinatários foi recusado.',
      limit_reached: 'Não foi enviada: o limite de envios da conta foi atingido.',
      too_large: 'Não foi enviada: a mensagem é grande demais.',
      account_suspended: 'Não foi enviada: o provedor suspendeu os envios da conta.',
      rejected: 'Não foi enviada: o provedor recusou a mensagem.',
      unavailable: 'Não foi enviada: o provedor de envio não respondeu.',
    },
    bounced: (people: string) => `Não chegou a ${people}. O motivo está nos detalhes.`,
    delivery: {
      delayed: 'atrasada, ainda tentando',
      delivered: 'entregue',
      bounced: 'devolvida',
      complained: 'marcada como spam por quem recebeu',
    },
    deliveryLabel: 'Entrega',
  },
  images: {
    blocked: 'As imagens de fora estão bloqueadas, porque podem avisar que você abriu a mensagem.',
    show: 'Mostrar imagens',
    always: (address: string) => `Sempre mostrar de ${address}`,
    stop: 'Parar de mostrar imagens deste remetente',
    loading: 'Carregando imagens',
    failed: (total: number) =>
      total === 1 ? '1 imagem não carregou.' : `${total.toString()} imagens não carregaram.`,
    trustFailed: 'Não foi possível guardar a escolha.',
  },
  attachments: {
    title: (total: number) => (total === 1 ? '1 anexo' : `${total.toString()} anexos`),
    unnamed: (position: number) => `Anexo ${position.toString()}`,
    download: (name: string) => `Baixar ${name}`,
    risky: 'Pode executar algo no seu dispositivo',
  },
  health: {
    title: 'Estado da instalação',
    loading: 'Conferindo a instalação',
    database: 'Banco de dados',
    storage: 'Arquivos',
    ok: 'Funcionando',
    unavailable: 'Indisponível',
    errorHeading: 'Não foi possível conferir a instalação',
    errorDescription: 'Verifique sua conexão e se o Worker está publicado.',
  },
  email: {
    label: 'E-mail',
    invalid: 'Informe um e-mail válido',
  },
  password: {
    label: 'Senha',
    show: 'Mostrar senha',
    hide: 'Ocultar senha',
    required: 'Informe a senha',
    newHint: (minimum: number) => `Pelo menos ${minimum.toString()} caracteres. Uma frase serve.`,
    tooShort: (minimum: number) => `Use entre ${minimum.toString()} e 128 caracteres`,
  },
  setup: {
    title: 'Configurar o Andoriko',
    description: 'Crie a conta do dono desta instalação.',
    code: 'Código de configuração',
    codeHint: 'Mostrado no fim da instalação. Vale uma vez.',
    codeInvalid: 'Confira o código: ele tem pelo menos 20 letras e números',
    name: 'Nome',
    nameInvalid: 'Informe seu nome, com até 80 caracteres',
    emailHint: 'Usado para entrar. Pode ser de outro serviço.',
    action: 'Criar conta e entrar',
  },
  signIn: {
    title: 'Entrar',
    action: 'Entrar',
    passkey: 'Entrar com passkey',
  },
  secondFactor: {
    title: 'Verificação em duas etapas',
    description: 'Abra seu aplicativo autenticador e informe o código do Andoriko.',
    code: 'Código',
    codeHint: 'Sem o aplicativo, use um código de recuperação.',
    codeInvalid: 'Informe os 6 dígitos ou um código de recuperação completo',
    action: 'Confirmar',
    back: 'Voltar',
  },
  recover: {
    title: 'Recuperar a conta',
    description:
      'Use a chave guardada na configuração. A verificação em duas etapas é desativada, as passkeys são removidas e todas as sessões são encerradas.',
    link: 'Não consigo entrar',
    action: 'Trocar a senha e entrar',
    back: 'Voltar para a entrada',
  },
  forgotPassword: {
    title: 'Trocar a senha',
    description: 'Enviamos um link ao e-mail de recuperação que você confirmou em Segurança.',
    emailHint: 'O e-mail que você usa para entrar.',
    action: 'Enviar link',
    useKey: 'Usar a chave de recuperação',
    sentHeading: 'Confira seu e-mail',
    sentDescription: (minutes: number) =>
      `Se a conta tiver um e-mail de recuperação confirmado, o link chega nele em instantes e vale por ${minutes.toString()} minutos. Se não chegar, use a chave de recuperação.`,
  },
  resetPassword: {
    title: 'Escolher outra senha',
    description:
      'Todas as sessões são encerradas. A verificação em duas etapas e as passkeys continuam como estão.',
    action: 'Trocar a senha',
    doneHeading: 'Senha trocada',
    doneDescription: 'Entre com a senha nova.',
    invalidDescription: 'Cada link vale uma vez e por pouco tempo. Peça outro para continuar.',
    askAgain: 'Pedir outro link',
  },
  confirmRecoveryEmail: {
    title: 'Confirmar o e-mail de recuperação',
    description:
      'Este endereço passa a receber o link para trocar a senha da conta. Confirme só se foi você quem pediu.',
    action: 'Confirmar',
    doneHeading: 'E-mail confirmado',
    doneDescription: 'Se você esquecer a senha, o link para trocá-la vai para ele.',
    open: 'Abrir o Andoriko',
    invalidDescription: 'Peça outro em Segurança, na sua conta.',
  },
  emailLink: { invalidHeading: 'Link vencido ou já usado' },
  recoveryEmail: {
    title: 'E-mail de recuperação',
    description: 'Recebe o link para trocar a senha, se você a esquecer.',
    label: 'E-mail',
    newLabel: 'Trocar por outro e-mail',
    hint: 'Use um que você abre sem entrar no Andoriko.',
    send: 'Enviar link',
    pending: (email: string) =>
      `Abra o link que foi para ${email}. O endereço só vale depois disso.`,
    remove: 'Remover e-mail',
    removeWarning: 'Sem ele, só a chave de recuperação troca uma senha esquecida.',
  },
  recoveryKey: {
    title: 'Guarde sua chave de recuperação',
    description:
      'Com ela você volta a entrar mesmo sem a senha e sem o aplicativo autenticador. Ela não será mostrada de novo.',
    label: 'Chave de recuperação',
    invalid: 'A chave tem 32 letras e números',
  },
  recoveryCodes: {
    title: 'Guarde seus códigos de recuperação',
    description:
      'Cada código substitui o aplicativo autenticador uma vez. Eles não serão mostrados de novo.',
  },
  savedValues: {
    copy: 'Copiar',
    download: 'Baixar arquivo',
    copied: 'Copiado.',
    copyFailed: 'Não foi possível copiar. Selecione o texto ou baixe o arquivo.',
    done: 'Já guardei',
  },
  security: {
    title: 'Segurança',
    on: 'Ativa',
    off: 'Desativada',
    totp: 'Verificação em duas etapas',
    totpDescription: 'Além da senha, pede um código do aplicativo autenticador.',
    codesLeft: (total: number) =>
      total === 1
        ? 'Resta 1 código de recuperação.'
        : `Restam ${total.toString()} códigos de recuperação.`,
    enableTotp: 'Ativar',
    disableTotp: 'Desativar verificação',
    disableTotpWarning: 'A senha passará a bastar para entrar.',
    renewCodes: 'Gerar novos códigos',
    renewCodesWarning: 'Os códigos anteriores deixam de valer.',
    keyDescription: 'Recupera a conta sem a senha e sem o aplicativo autenticador.',
    renewKey: 'Gerar nova chave',
    renewKeyWarning: 'A chave anterior deixa de valer.',
  },
  passkeys: {
    title: 'Passkeys',
    description:
      'Entre com a biometria ou o PIN do dispositivo, sem senha e sem código. Funciona só no endereço desta instalação.',
    unsupported: 'Este navegador não oferece passkeys.',
    add: 'Adicionar passkey',
    name: 'Nome',
    nameHint: 'Para reconhecer depois. Ex.: Notebook.',
    nameInvalid: 'Informe um nome, com até 60 caracteres',
    create: 'Continuar',
    createdOn: (date: string) => `Criada em ${date}.`,
    usedOn: (date: string) => `Último uso em ${date}.`,
    neverUsed: 'Ainda não usada.',
    remove: 'Remover',
    removeTitle: (name: string) => `Remover a passkey ${name}`,
    removeWarning: 'Ela deixa de entrar nesta conta. Depois, apague-a também do dispositivo.',
  },
  totp: {
    title: 'Ativar a verificação',
    description: 'Leia o QR code com um aplicativo autenticador e informe o código gerado.',
    qrLabel: 'QR code para o aplicativo autenticador',
    manual: 'Se não puder ler, digite esta chave no aplicativo:',
    code: 'Código de 6 dígitos',
    codeInvalid: 'Informe os 6 dígitos',
    action: 'Ativar',
  },
  identity: {
    title: 'Confirme que é você',
    description: 'Por segurança, esta ação precisa de confirmação.',
    action: 'Confirmar',
    passkey: 'Usar passkey',
  },
  account: {
    title: 'Conta',
    profile: 'Perfil',
    saveProfile: 'Salvar',
    profileSaved: 'Perfil salvo.',
    passwordDescription: 'Ao trocar, as outras sessões são encerradas.',
    newPassword: 'Nova senha',
    changePassword: 'Trocar senha',
    passwordSaved: 'Senha trocada.',
  },
  picture: {
    title: 'Foto',
    ofPerson:
      'Quem usa esta instalação a vê ao lado das suas mensagens. O local e os outros dados do arquivo não são guardados.',
    ofMailbox:
      'Quem usa esta instalação a vê ao lado das mensagens desta caixa. Sem ela, aparece a foto da pessoa, se só uma usa a caixa.',
    upload: 'Enviar uma foto',
    avatar: 'Criar um avatar',
    remove: 'Remover a foto',
    saving: 'Salvando…',
    saved: 'Foto salva.',
    removed: 'Foto removida.',
    unreadable: 'Não foi possível abrir este arquivo como imagem. Tente uma em JPEG, PNG ou WebP.',
    notCreated: 'O navegador não conseguiu gerar a imagem. Tente outra.',
    removal: {
      title: 'Remover a foto?',
      warning: 'As iniciais voltam a aparecer no lugar dela.',
    },
    crop: {
      title: 'Ajustar a foto',
      frame: 'Posição da foto',
      hint: 'Arraste para posicionar.',
      keyboardHint: 'No teclado, use as setas.',
      zoom: 'Aproximação',
      confirm: 'Salvar',
    },
    avatars: {
      title: 'Criar um avatar',
      drawing: 'Desenho',
      drawings: {
        swallow: 'Andorinha',
        envelope: 'Envelope',
        plane: 'Avião de papel',
        boat: 'Barco',
        mountain: 'Montanha',
        leaf: 'Folha',
        moon: 'Lua',
        cat: 'Gato',
      },
      color: 'Cor',
      colors: {
        blue: 'Azul',
        sky: 'Azul-claro',
        night: 'Azul-noite',
        terracotta: 'Terracota',
        clay: 'Terracota-clara',
        cloud: 'Cinza',
      },
      confirm: 'Salvar',
    },
  },
  notifications: {
    title: 'Notificações',
    description: 'Avisa neste aparelho quando chega uma mensagem, mesmo com o app fechado.',
    enable: 'Ligar neste aparelho',
    disable: 'Desligar neste aparelho',
    showContent: 'Mostrar remetente e assunto, também na tela bloqueada',
    needsInstall: 'No iPhone e no iPad, as notificações só funcionam com o app instalado.',
    unsupported: 'Este navegador não oferece notificações.',
    blocked:
      'As notificações estão bloqueadas para este endereço. Libere nas configurações do navegador e abra esta página de novo.',
    refused:
      'O navegador não conseguiu ligar as notificações. No Brave, ligue antes "Usar serviços do Google para mensagens push", em Privacidade e segurança.',
  },
  sessions: {
    title: 'Sessões ativas',
    description: 'Dispositivos em que sua conta está aberta.',
    device: (browser: string, system: string) => `${browser} no ${system}`,
    unknownDevice: 'Dispositivo desconhecido',
    details: (created: string, seen: string) => `Entrou em ${created}. Último uso em ${seen}.`,
    current: 'Esta sessão',
    end: 'Encerrar',
    endOne: (device: string) => `Encerrar a sessão ${device}`,
    endOthers: 'Encerrar as outras',
    endOthersWarning: 'Os outros dispositivos precisarão entrar de novo.',
  },
  connection: {
    offline: 'Sem conexão',
    description:
      'O Andoriko abre sem internet, mas as mensagens ficam no servidor. A tela volta sozinha quando a conexão voltar.',
  },
  updates: {
    ready: 'Há uma versão nova do Andoriko.',
    action: 'Atualizar o app',
    blocked: 'A mensagem aberta ainda não foi salva. Atualize depois que ela for.',
  },
  install: {
    action: 'Instalar app',
    invitation: 'Instale o Andoriko para abri-lo como um app.',
    steps: 'Para instalar, toque em Compartilhar e depois em "Adicionar à Tela de Início".',
    gotIt: 'Entendi',
    done: 'App instalado',
  },
  signOut: {
    action: 'Sair',
    failed: 'Não foi possível sair. Tente novamente.',
  },
  requestErrors: {
    invalidCredentials: 'E-mail ou senha incorretos.',
    invalidSecondFactor: 'Código incorreto ou já usado.',
    invalidRecoveryKey: 'E-mail ou chave de recuperação incorretos.',
    invalidPasskey: 'Esta passkey não foi aceita. Ela pode ter sido removida da conta.',
    passkeyExists: 'Este dispositivo já tem uma passkey desta conta.',
    passkeyNotConfirmed: 'A passkey não foi confirmada. Tente novamente.',
    confirmationRequired: 'Confirme sua identidade para continuar.',
    credentialRefused: 'O provedor recusou a chave ou a senha. Nada foi salvo.',
    providerUnreachable:
      'O provedor não respondeu como esperado. Confira o servidor e a porta. Nada foi salvo.',
    emailTaken: 'Este e-mail já é usado por outra conta.',
    tokenRefused:
      'O Cloudflare recusou o token. Confira se ele foi copiado inteiro e se ainda vale. Nada foi mudado.',
    tokenIncomplete: 'Falta uma permissão no token. Crie outro pelo botão, que já traz as certas.',
    tokenWithoutDomains:
      'O token vale, mas não alcança nenhum domínio. Escolha os domínios ao criá-lo.',
    cloudflareUnreachable: 'O Cloudflare não respondeu como esperado. Tente de novo daqui a pouco.',
    changeRejected:
      'O Cloudflare não aceitou a mudança. Confira se outro serviço de e-mail ainda usa este domínio.',
    previewOutdated:
      'O que precisa mudar não é mais o que você viu. Nada foi mudado. Confira a lista nova e tente de novo.',
    localAddress: 'Este endereço é desta instalação. Use um que você abre sem entrar no Andoriko.',
    emailNotSent:
      'O link não saiu. Quem administra precisa conferir se algum domínio consegue enviar, em Envio.',
    addressTaken: 'Este endereço já é de uma caixa.',
    domainUnknown: 'Só o dono pode usar um domínio que a instalação ainda não tem.',
    limitReached: 'Esta caixa chegou ao limite. Remova um para incluir outro.',
    invalidPicture: 'Esta foto não foi aceita. Escolha outra imagem.',
    mailboxHasScheduled:
      'Há mensagens desta caixa que ainda vão sair. Quem as agendou precisa cancelar, ou espere elas saírem.',
    accountDisabled: 'Esta conta está desativada. Fale com quem administra o Andoriko.',
    personChanged: 'Esta conta mudou enquanto você decidia. Confira a lista e tente de novo.',
    roleRequired: 'Seu papel não permite esta ação.',
    invalidSetupCode: 'Código de configuração incorreto.',
    tooManyAttempts: (minutes: number) =>
      `Muitas tentativas. Tente de novo em ${minutes.toString()} min.`,
    unknown: 'Não foi possível concluir. Tente novamente.',
  },
  unavailable: {
    title: 'Sem resposta do servidor',
    description: 'Não foi possível abrir sua sessão. Verifique sua conexão e tente novamente.',
  },
  sendingDomains: {
    title: 'Envio',
    description:
      'Por onde sai o que cada domínio envia. A escolha vale para todas as caixas do domínio, inclusive para o que já está agendado.',
    none: 'Nenhum domínio para configurar. O domínio aparece aqui quando tem um endereço.',
    provider: 'Provedor',
    apiKey: 'Chave de API',
    apiKeyHint:
      'Com uma chave de acesso total, as respostas se juntam à conversa. Com uma que só envia, a primeira resposta pode abrir outra conversa.',
    host: 'Servidor',
    hostInvalid: 'Digite um endereço como smtp.example.com.',
    port: 'Porta',
    username: 'Usuário',
    usernameInvalid: 'Digite o usuário.',
    password: 'Senha',
    credentialInvalid: 'Digite a chave ou a senha.',
    credentialStored: 'A que está guardada não aparece. Para salvar, digite de novo.',
    notes: {
      cloudflare: 'Não precisa de chave. O domínio precisa estar ativo para envio no Cloudflare.',
      resend:
        'O domínio precisa estar verificado no Resend. Entregas e devoluções aparecem só no painel do Resend.',
      smtp: 'A conexão sempre usa TLS. Uma devolução chega como e-mail na caixa do remetente.',
    },
    save: 'Salvar',
    saved: 'Provedor salvo.',
  },
  domains: {
    title: 'Domínios',
    description:
      'O que cada domínio precisa para receber e enviar, conferido no Cloudflare. Conferir não muda nada.',
    addresses: (total: number) =>
      total === 0
        ? 'Nenhum endereço aqui'
        : total === 1
          ? '1 endereço'
          : `${total.toString()} endereços`,
    inactive: 'Inativo no Cloudflare',
    outOfReach: 'Fora do alcance do token',
    checksLabel: 'Verificações',
    checkAgain: 'Conferir de novo',
    actions: {
      resolve: 'Resolver',
      change: 'Mudar',
      turnOn: 'Ligar',
      turnOff: 'Desligar',
      confirm: 'Mudar no Cloudflare',
    },
    confirm: {
      route: {
        title: (address: string) => `Levar ${address} ao Andoriko?`,
        message: (today: string) =>
          `Hoje: ${today} As mensagens novas passam a chegar só ao Andoriko. Para voltar atrás, use o painel do Cloudflare.`,
      },
      catchAll: {
        title: 'Levar a regra geral ao Andoriko?',
        message: (today: string, domain: string) =>
          `Hoje: ${today} A mudança vale para todo endereço de ${domain} sem regra própria: o Andoriko recebe os que estão em uma caixa e recusa os outros. Para voltar atrás, use o painel do Cloudflare.`,
      },
      subaddressing: {
        on: {
          title: 'Ligar as etiquetas?',
          message: (domain: string) =>
            `Vale para todos os endereços de ${domain}, inclusive os de outros sistemas: nome+etiqueta@ passa a seguir a regra de nome@.`,
        },
        off: {
          title: 'Desligar as etiquetas?',
          message: (domain: string) =>
            `Vale para todos os endereços de ${domain}: nome+etiqueta@ passa a seguir a regra geral.`,
        },
      },
    },
    receiving: {
      title: (host: string) => `Receber em ${host}`,
      description:
        'O Cloudflare vai criar no DNS os registros que faltam e proteger todos contra edição. Nada muda até você apertar o botão.',
      blocked: 'Antes de ligar o recebimento, resolva isto no Cloudflare:',
      ready:
        'O recebimento está ligado. O resto da internet pode levar alguns minutos para ver os registros novos.',
      recordsLabel: 'Registros do DNS',
      exists: 'Já existe',
      willCreate: 'Será criado',
      missing: 'Falta',
      priority: (value: number) => `(prioridade ${value.toString()})`,
      unchanged:
        'O site, o envio e os outros registros não mudam. Cada endereço ainda precisa de uma regra para chegar ao Andoriko.',
      connect: 'Ligar recebimento',
      blockers: {
        inactive:
          'O domínio não está ativo. Confira se os servidores de nomes foram trocados onde ele foi comprado.',
        domainFirst: (domain: string) =>
          `Um subdomínio só recebe depois do domínio. Ligue primeiro o recebimento de ${domain}.`,
        otherServers: (servers: string) =>
          `Outro serviço recebe os e-mails hoje: ${servers}. Ao apagar os registros MX dele, as mensagens novas deixam de chegar lá. Guarde antes o que precisa.`,
        otherSpf: (record: string) =>
          `Já existe um SPF, e só pode haver um: "${record}". Inclua nele "include:_spf.mx.cloudflare.net", antes do final.`,
      },
    },
    summary: (total: number) =>
      total === 0
        ? 'Tudo certo.'
        : total === 1
          ? '1 item precisa de atenção.'
          : `${total.toString()} itens precisam de atenção.`,
    levels: { ok: 'Certo', warning: 'Atenção', problem: 'Problema' },
    token: {
      title: 'Acesso ao Cloudflare',
      missing:
        'Um token deixa o Andoriko ler e ajustar os seus domínios. Ele é opcional: sem ele, tudo continua possível pela linha de comando.',
      active:
        'O token está guardado, cifrado, e nunca é mostrado. Ele só alcança os domínios escolhidos ao criá-lo.',
      refused:
        'O Cloudflare não aceita mais o token guardado. Ele venceu, foi apagado ou perdeu permissões.',
      unreadable: 'O token guardado não abre, porque a chave de criptografia mudou. Guarde outro.',
      unreachable:
        'O token está guardado, mas o Cloudflare não respondeu agora. Tente de novo daqui a pouco.',
      steps: [
        'Abra o Cloudflare pelo botão abaixo. As permissões já vêm marcadas.',
        'Troque "All Domains" por "Specified Domains" e escolha só os que o Andoriko vai usar.',
        'Crie o token, copie e cole aqui. O Cloudflare só o mostra uma vez.',
      ],
      create: 'Criar token no Cloudflare',
      label: 'Token do Cloudflare',
      invalid: 'Cole o token inteiro, sem espaços',
      save: 'Conferir e guardar',
      remove: 'Remover token',
      removeTitle: 'Remover o token?',
      removeWarning:
        'O Andoriko deixa de ler e ajustar os seus domínios. Receber e enviar continuam como estão. O token continua valendo no Cloudflare até você apagá-lo lá.',
    },
    routes: {
      andoriko: 'Vai para o Andoriko.',
      none: 'Desligado: o que não tem regra é recusado.',
      drop: 'Descarta as mensagens sem avisar quem enviou.',
      worker: (name: string) => `Vai para o Worker "${name}".`,
      forward: (name: string) => `É encaminhado para ${name}.`,
    },
    checks: {
      zone: {
        title: 'Domínio no Cloudflare',
        detail:
          'O domínio não está ativo. Confira no Cloudflare se os servidores de nomes foram trocados onde ele foi comprado.',
      },
      routing: {
        title: 'Recebimento de e-mail',
        ready: 'O Email Routing está ativo.',
        disabled: 'O Email Routing está desligado, e o domínio não recebe por aqui.',
        misconfigured: 'O Email Routing está ligado, mas faltam registros no DNS.',
      },
      mx: {
        title: (host: string) => `Quem recebe por ${host}`,
        ok: 'O registro MX aponta para o Cloudflare.',
        elsewhere:
          'O registro MX não existe ou aponta para outro serviço. Enquanto for assim, as mensagens não chegam ao Andoriko. Uma mudança recente pode levar alguns minutos para aparecer.',
      },
      sending: {
        title: (host: string) => `Envio por ${host}`,
        ok: 'Os registros de envio do Cloudflare estão publicados.',
        off: (host: string) =>
          `Faltam registros de envio. Para ativar, rode "pnpm andoriko domain enable ${host}".`,
        other: (provider: string) => `Envia por ${provider}. Os registros são conferidos lá.`,
      },
      dmarc: {
        title: (host: string) => `DMARC de ${host}`,
        missing:
          'Não há política DMARC. Sem ela, o Gmail e o Outlook desconfiam mais das mensagens. Comece com "v=DMARC1; p=none".',
        none: 'A política só observa: uma mensagem falsa em nome do domínio ainda é entregue. Depois de conferir os envios, troque por "quarantine" ou "reject".',
        quarantine: 'Mensagens falsas em nome do domínio vão para o spam.',
        reject: 'Mensagens falsas em nome do domínio são recusadas.',
      },
      address: {
        ok: 'As mensagens chegam ao Andoriko.',
        viaCatchAll: 'As mensagens chegam ao Andoriko pela regra geral do domínio.',
        noRule: 'Nenhuma regra leva as mensagens ao Andoriko, e elas são recusadas.',
        diverted: (route: string, isCatchAll: boolean) =>
          isCatchAll
            ? `Não chega ao Andoriko, porque vale a regra geral do domínio. ${route}`
            : `Não chega ao Andoriko, porque há uma regra só para ele. ${route}`,
      },
      unknownAddress:
        'Tem regra para o Andoriko, mas não está em nenhuma caixa. Quem escreve para ele recebe uma recusa. Inclua o endereço em uma caixa ou apague a regra.',
      catchAll: 'Regra geral, para endereços sem regra',
      subaddressing: {
        title: (domain: string) => `Etiquetas, como nome+etiqueta@${domain}`,
        on: 'Ligadas: chegam ao mesmo lugar que nome@.',
        off: 'Desligadas: seguem a regra geral.',
      },
      rules: {
        title: 'Regras de endereço',
        used: (total: number, limit: number) =>
          `${total.toString()} de ${limit.toString()} em uso.`,
        many: (total: number, limit: number) =>
          `${total.toString()} de ${limit.toString()} em uso. Antes de acabar, aponte a regra geral para o Andoriko: ele recusa o endereço que não existe.`,
      },
    },
  },
  overview: {
    title: 'Visão geral',
    description: 'O movimento da instalação inteira, sem nada do conteúdo das mensagens.',
    received: 'Recebidas',
    sent: 'Enviadas',
    lastDays: (days: number) => `nos últimos ${days.toString()} dias`,
    showTable: 'Ver os números por dia',
    day: 'Dia',
    unsent: (total: number) =>
      total === 1
        ? '1 mensagem não saiu. Quem a enviou vê o aviso e pode tentar de novo.'
        : `${total.toLocaleString('pt-BR')} mensagens não saíram. Quem as enviou vê o aviso e pode tentar de novo.`,
    backupProblem: {
      failed: 'O último backup falhou.',
      late: 'Faz mais de dois dias que nenhum backup termina.',
    },
    openBackup: 'Ver backups',
    failed: {
      title: (total: number) =>
        total === 1
          ? '1 mensagem recebida com falha'
          : `${total.toLocaleString('pt-BR')} mensagens recebidas com falha`,
      description: 'O original está guardado, e tentar de novo não duplica a mensagem.',
      retryOne: (recipient: string) => `Tentar de novo a mensagem para ${recipient}`,
      noMailbox:
        'O endereço não está em nenhuma caixa aberta. Inclua-o em uma para tentar de novo.',
    },
    outcomes: {
      title: 'O que aconteceu com as enviadas',
      description: 'Uma contagem por destinatário, nos últimos 30 dias.',
      delivered: 'Entregues',
      delayed: 'Atrasadas',
      bounced: 'Devolvidas',
      complained: 'Marcadas como spam',
      unknown: 'Sem notícia',
    },
    usage: {
      title: 'Limites do Cloudflare',
      databaseLabel: 'Banco de dados em uso',
      database: (used: string, limit: string) => `Banco de dados: ${used} de ${limit}.`,
      month: (sent: string, included: string) =>
        `Enviadas pelo Andoriko neste mês: ${sent}. O plano pago inclui ${included} e-mails por mês, somando todos os sistemas da conta.`,
    },
    version: {
      title: 'Versão',
      installed: (version: string) => `Andoriko ${version}.`,
      upToDate: 'É a mais nova.',
      unknown: 'Não deu para conferir agora se há uma versão nova.',
      available: (version: string) => `A versão ${version} está disponível.`,
      notes: 'Ver o que mudou',
      howTo: 'Nada muda sozinho. Para atualizar, rode na pasta em que você instalou:',
      howToByButton:
        'Nada muda sozinho. Para atualizar, abra o repositório que o botão criou, troque a data no fim do README.md e faça o commit.',
    },
  },
  backup: {
    title: 'Backup',
    description: (days: number) =>
      `Uma cópia por dia, com mensagens, anexos, caixas e pessoas, guardada por ${days.toString()} dias. A última boa nunca é apagada.`,
    scope:
      'As cópias ficam em outro bucket (R2) da mesma conta do Cloudflare. Elas protegem de erros e defeitos, mas não da perda da conta.',
    secrets:
      'Não entram as credenciais de envio, o token do Cloudflare nem a verificação em duas etapas, que precisam ser refeitos depois de restaurar.',
    start: 'Fazer backup agora',
    download: 'Baixar',
    downloadOne: (date: string) => `Baixar a cópia de ${date}`,
    downloadHint:
      'O arquivo baixado tem as mensagens de todas as caixas, sem senha. Guarde-o em um lugar seguro. Para usá-lo, rode "pnpm andoriko restore".',
    listHeading: 'Cópias',
    emptyHeading: 'Nenhuma cópia ainda',
    emptyDescription: 'A primeira começa sozinha em até 15 minutos.',
    phases: {
      messages: 'Copiando as mensagens',
      tables: 'Copiando caixas, pessoas e configurações',
      files: 'Copiando originais e anexos',
      check_parts: 'Conferindo os dados',
      check_files: 'Conferindo os arquivos',
    },
    complete: 'Pronta e conferida',
    failures: {
      interrupted: 'Parou no meio e foi descartada.',
      damaged: (total: number) =>
        total === 1
          ? '1 item está diferente ou faltando no bucket. O próximo backup o copia de novo.'
          : `${total.toLocaleString('pt-BR')} itens estão diferentes ou faltando no bucket. O próximo backup os copia de novo.`,
      error: 'O Cloudflare não respondeu como esperado. O Andoriko tenta de novo em 6 horas.',
    },
    triggers: { automatic: 'Automática', manual: 'Pedida' },
    counts: (messages: number, files: number, size: string) =>
      `${messages.toLocaleString('pt-BR')} ${messages === 1 ? 'mensagem' : 'mensagens'}, ${files.toLocaleString('pt-BR')} ${files === 1 ? 'arquivo' : 'arquivos'}, ${size}`,
  },
  managedMailboxes: {
    title: 'Gerenciar caixas',
    description:
      'Todas as caixas da instalação. Administrar uma caixa não mostra as mensagens: só quem tem acesso a ela lê.',
    emptyHeading: 'Nenhuma caixa ainda',
    emptyDescription: 'Crie a primeira abaixo.',
    nobody: 'Ninguém acessa',
    noAddress: 'Sem endereço',
    create: 'Criar caixa',
    createDescription: 'Depois de criar, inclua os endereços e quem vai acessar.',
    createAction: 'Criar e continuar',
    name: 'Nome da caixa',
    rename: 'Renomear',
    addresses: 'Endereços',
    addressesDescription:
      'Com um token do Cloudflare guardado em Domínios, o endereço novo já passa a receber. Sem ele, use "pnpm andoriko address add".',
    added: {
      ready: (address: string) => `${address} já recebe nesta caixa.`,
      receiving_off: (address: string) =>
        `${address} está na caixa, mas o domínio ainda não recebe pelo Cloudflare. O dono liga o recebimento em Domínios.`,
      elsewhere: (address: string) =>
        `${address} está na caixa, mas hoje as mensagens dele vão para outro lugar. O dono decide a troca em Domínios.`,
      unknown: (address: string) =>
        `${address} está na caixa, mas não foi possível criar a regra dele no Cloudflare. O dono resolve em Domínios, ou com "pnpm andoriko address add ${address}".`,
    },
    newAddress: 'Novo endereço',
    addressInvalid: 'Digite um endereço completo, sem o sinal +',
    addAddress: 'Incluir endereço',
    removeAddress: {
      label: (address: string) => `Remover ${address}`,
      title: (address: string) => `Remover ${address}?`,
      warning:
        'As mensagens novas para ele serão recusadas, e quem enviar recebe um aviso. As que já chegaram continuam na caixa.',
      action: 'Remover',
    },
    access: 'Quem acessa',
    accessDescription: 'Lê, organiza e envia por esta caixa. Cada mudança fica em Atividades.',
    hasAccess: 'Tem acesso',
    include: 'Incluir',
    includeOne: (name: string) => `Incluir ${name}`,
    exclude: 'Tirar acesso',
    excludeOne: (name: string) => `Tirar o acesso de ${name}`,
    includeSelf: {
      title: 'Incluir você nesta caixa?',
      warning: 'Você passa a ler todas as mensagens dela. Isso fica registrado em Atividades.',
    },
    close: {
      heading: 'Excluir a caixa',
      title: (name: string) => `Excluir ${name}?`,
      warning:
        'A caixa some para todos na hora e passa a recusar e-mails. Em 30 dias, as mensagens e os arquivos são apagados; até lá, dá para trazer de volta.',
      action: 'Excluir caixa',
    },
    closed:
      'Ninguém abre esta caixa, e ela recusa e-mails. No fim do prazo, as mensagens e os arquivos são apagados de vez.',
    reopen: 'Trazer de volta',
    missingHeading: 'Caixa não encontrada',
    missingDescription: 'Ela pode ter sido apagada no fim do prazo.',
  },
  people: {
    title: 'Pessoas',
    description:
      'Quem usa esta instalação. Administrar não dá acesso às mensagens: cada caixa tem as próprias pessoas.',
    self: 'Você',
    role: 'Papel',
    roles: { member: 'Membro', admin: 'Admin', owner: 'Dono' },
    roleHints: {
      member: 'Usa as caixas em que for incluído.',
      admin: 'Também cuida de membros, caixas e endereços.',
    },
    makeRole: { member: 'Tornar membro', admin: 'Tornar admin', owner: 'Tornar dono' },
    disabled: 'Desativada',
    leavesOn: (date: string) => `Será excluída em ${date}`,
    actions: (name: string) => `Ações de ${name}`,
    restore: 'Reativar',
    leaving: {
      disabled: {
        action: 'Desativar',
        title: (name: string) => `Desativar ${name}?`,
        warning:
          'As sessões são encerradas na hora, e a pessoa não entra até ser reativada. O que ela já agendou continua e sai no horário.',
      },
      deleting: {
        action: 'Excluir',
        title: (name: string) => `Excluir ${name}?`,
        warning:
          'As sessões são encerradas na hora. Em 30 dias, a conta, os rascunhos e as assinaturas são apagados; até lá, dá para reativar. As caixas e as mensagens continuam.',
      },
    },
    invite: 'Convidar',
    inviteDescription: (days: number) =>
      `Cria um link que vale uma vez e vence em ${days.toString()} dias. Envie só a quem vai usar: quem abrir o link cria a conta.`,
    nameInvalid: 'Informe o nome, com até 80 caracteres',
    createLink: 'Criar link',
    link: 'Link do convite',
    linkReady: (name: string) => `Convite de ${name} criado. O link não aparece de novo.`,
    copyLink: 'Copiar link',
    copyFailed: 'Não foi possível copiar. Selecione o link e copie.',
    pending: 'Convites em aberto',
    expiresOn: (date: string) => `Vence em ${date}`,
    cancelInviteOf: (name: string) => `Cancelar o convite de ${name}`,
  },
  invite: {
    title: 'Criar sua conta',
    description: 'Você recebeu um convite para usar o Andoriko.',
    invalidHeading: 'Convite vencido ou já usado',
    invalidDescription: 'Peça outro link a quem convidou você.',
    signedInHeading: 'Você já entrou em uma conta',
    signedInDescription: 'Saia dela e abra o link de novo para usar o convite.',
  },
  activities: {
    title: 'Atividades',
    description:
      'Quem mudou o quê na administração. Nunca mostra assunto nem conteúdo de mensagens, e ninguém pode apagar.',
    emptyHeading: 'Nenhuma atividade ainda',
    emptyDescription: 'As mudanças feitas na administração aparecem aqui.',
    older: 'Ver mais antigas',
    sendingProviderChanged: (domain: string, provider: string) =>
      `O envio de ${domain} passou para ${provider}`,
    personInvited: (name: string, role: string) => `Convidou ${name}. Papel: ${role}`,
    inviteCancelled: (name: string) => `Cancelou o convite de ${name}`,
    personJoined: (role: string) => `Entrou por convite. Papel: ${role}`,
    personRoleChanged: (name: string, role: string) => `Mudou o papel de ${name} para ${role}`,
    personStatusChanged: {
      active: (name: string) => `Reativou ${name}`,
      disabled: (name: string) => `Desativou ${name}`,
      deleting: (name: string) => `Marcou ${name} para exclusão`,
    },
    personDeleted: (name: string) => `A conta de ${name} foi apagada no fim do prazo`,
    backupRequested: 'Pediu um backup',
    backupDownloaded: (date: string) => `Baixou o backup de ${date}`,
    backupRestored: (date: string) => `A instalação foi restaurada do backup de ${date}`,
    backupFailed: {
      interrupted: 'O backup parou no meio',
      damaged: 'O backup não passou na conferência',
      error: 'O backup falhou',
    },
    deliveryRetried: (recipient: string) => `Tentou de novo a mensagem para ${recipient}`,
    receivingRequested: (host: string) => `Mandou ligar o recebimento de ${host} no Cloudflare`,
    addressRouteRequested: (address: string, from: string) =>
      `Mandou levar ${address} ao Andoriko. Antes: ${from}`,
    catchAllRequested: (domain: string, from: string) =>
      `Mandou levar a regra geral de ${domain} ao Andoriko. Antes: ${from}`,
    subaddressingRequested: {
      on: (domain: string) => `Mandou ligar as etiquetas de ${domain}`,
      off: (domain: string) => `Mandou desligar as etiquetas de ${domain}`,
    },
    cloudflareTokenChanged: {
      saved: 'Guardou um token do Cloudflare',
      removed: 'Removeu o token do Cloudflare',
    },
    mailboxCreated: (mailbox: string) => `Criou a caixa ${mailbox}`,
    mailboxRenamed: (mailbox: string, name: string) => `Renomeou a caixa ${mailbox} para ${name}`,
    mailboxPictureChanged: (mailbox: string) => `Trocou a foto da caixa ${mailbox}`,
    mailboxPictureRemoved: (mailbox: string) => `Removeu a foto da caixa ${mailbox}`,
    mailboxStatusChanged: {
      active: (mailbox: string) => `Trouxe de volta a caixa ${mailbox}`,
      deleting: (mailbox: string) => `Marcou a caixa ${mailbox} para exclusão`,
    },
    mailboxImportStarted: (mailbox: string) => `Importou mensagens para a caixa ${mailbox}`,
    filterSaved: (mailbox: string) => `Salvou um filtro da caixa ${mailbox}`,
    filterRemoved: (mailbox: string) => `Removeu um filtro da caixa ${mailbox}`,
    senderBlocked: (mailbox: string) => `Bloqueou um remetente na caixa ${mailbox}`,
    senderUnblocked: (mailbox: string) => `Desbloqueou um remetente na caixa ${mailbox}`,
    mailboxSpamLevelChanged: (mailbox: string, level: string) =>
      `Mudou o filtro de spam da caixa ${mailbox} para ${level.toLowerCase()}`,
    mailboxRetentionChanged: {
      trash: (mailbox: string, days: number | null) =>
        days === null
          ? `Desligou a limpeza da lixeira da caixa ${mailbox}`
          : `Mudou a limpeza da lixeira da caixa ${mailbox} para ${days.toString()} dias`,
      spam: (mailbox: string, days: number | null) =>
        days === null
          ? `Desligou a limpeza do spam da caixa ${mailbox}`
          : `Mudou a limpeza do spam da caixa ${mailbox} para ${days.toString()} dias`,
    },
    mailboxExported: (mailbox: string) => `Exportou a caixa ${mailbox}`,
    mailboxDeleted: (mailbox: string) => `A caixa ${mailbox} foi apagada no fim do prazo`,
    addressAdded: (address: string, mailbox: string) => `Incluiu ${address} na caixa ${mailbox}`,
    addressRemoved: (address: string, mailbox: string) => `Removeu ${address} da caixa ${mailbox}`,
    memberAdded: (name: string, mailbox: string) => `Deu a ${name} acesso à caixa ${mailbox}`,
    memberRemoved: (name: string, mailbox: string) =>
      `Tirou de ${name} o acesso à caixa ${mailbox}`,
  },
  spamNotice: {
    automatic:
      'O Andoriko pôs esta mensagem no spam. Se errou, use "Não é spam" para ele aprender.',
    manual: 'Alguém com acesso à caixa marcou esta mensagem como spam, ou ela foi importada assim.',
    reasons: {
      blocked: 'O remetente está bloqueado nesta caixa. Desbloqueie em Filtros e bloqueios.',
      sender: 'Outra mensagem deste remetente foi marcada como spam nesta caixa.',
      own_address: 'Ela diz vir de um endereço desta instalação, mas não prova.',
      failed_check: 'O domínio do remetente nega que ela seja dele.',
      words: 'O texto parece com o das mensagens marcadas como spam nesta caixa.',
      hidden_address: 'O nome mostra um endereço diferente do que enviou.',
      risky_file: 'Um anexo pode executar algo ao ser aberto.',
      unverified: 'Não dá para confirmar quem enviou.',
      reply_elsewhere: 'A resposta iria para outro domínio.',
    },
  },
  filters: {
    title: 'Filtros e bloqueios',
    description:
      'O que cada caixa faz sozinha com o que chega. Vale para todas as pessoas que acessam a caixa.',
    mailbox: 'Caixa',
    heading: 'Filtros',
    explanation:
      'Cada mensagem que chega passa por todos os filtros. Se um arquiva e outro exclui, ela é arquivada. O que vai para o spam fica de fora.',
    none: 'Nenhum filtro nesta caixa.',
    newFilter: 'Novo filtro',
    editFilter: 'Editar filtro',
    matching:
      'A mensagem precisa combinar com todos os campos que você preencher. Em cada campo, basta um dos itens. Separe os itens com vírgula.',
    fields: {
      from: 'De',
      to: 'Para',
      subject: 'Assunto',
      words: 'Contém',
    },
    hints: {
      from: 'Nome, endereço ou domínio de quem envia.',
      to: 'Inclui quem está em cópia.',
      subject: 'Palavras inteiras, sem diferença de acento nem de maiúsculas.',
      words: 'No assunto ou no texto.',
    },
    invalidTerm: 'Precisa ter uma letra ou um número, e até 200 caracteres',
    hasAttachment: 'Tem anexo',
    destination: 'O que fazer',
    destinationHint: 'O que é arquivado, excluído ou marcado como lido chega sem notificação.',
    keep: 'Manter na caixa de entrada',
    folders: { archive: 'Arquivar', trash: 'Mover para a lixeira' },
    markRead: 'Marcar como lida',
    star: 'Marcar com estrela',
    noConditions: 'Preencha ao menos um campo, sem itens inválidos.',
    noActions: 'Escolha o que fazer com a mensagem.',
    show: 'Ver o que muda',
    matched: (matched: number, changed: number) => {
      if (matched === 0) return 'Nenhuma mensagem que já chegou combina com este filtro.';
      const found =
        matched === 1
          ? '1 mensagem combina'
          : `${matched.toLocaleString('pt-BR')} mensagens combinam`;
      if (changed === 0) return `${found}, e nenhuma mudaria.`;
      return `${found}, e ${changed === 1 ? '1 mudaria' : `${changed.toLocaleString('pt-BR')} mudariam`}.`;
    },
    examples: 'Exemplos do que combina',
    applyNow: (total: number) =>
      total === 1
        ? 'Mudar também a que já chegou'
        : `Mudar também as ${total.toLocaleString('pt-BR')} que já chegaram`,
    save: 'Salvar filtro',
    saved: 'Filtro salvo.',
    applied: 'Filtro salvo e aplicado ao que já chegou',
    partlyApplied: 'Filtro salvo, mas só uma parte do que já chegou mudou',
    removed: 'Filtro removido',
    edit: (filter: string) => `Editar o filtro ${filter}`,
    remove: (filter: string) => `Remover o filtro ${filter}`,
  },
  blocking: {
    heading: 'Remetentes bloqueados',
    explanation:
      'O que eles enviarem vai direto para o spam, mesmo com o filtro de spam desligado. Quem enviou não fica sabendo.',
    sender: 'Endereço ou domínio',
    hint: 'Um domínio, como example.com, bloqueia todos os endereços dele e dos subdomínios.',
    invalid: 'Digite um endereço ou um domínio, como example.com.',
    action: 'Bloquear',
    blockSender: 'Bloquear remetente',
    unblock: (sender: string) => `Desbloquear ${sender}`,
    done: (sender: string) => `${sender} bloqueado. As próximas mensagens vão para o spam.`,
    undone: (sender: string) => `${sender} desbloqueado`,
  },
  spamSettings: {
    title: 'Filtro de spam',
    description:
      'Toda mensagem que vai sozinha para o spam diz por quê. Nada é recusado nem apagado por este filtro.',
    learning:
      'Ele aprende com "Marcar como spam", "Não é spam" e com o que você arquiva. O que aprende vale só para a caixa e não sai desta instalação.',
    shared: 'O nível vale para todas as pessoas que acessam a caixa.',
    level: (mailbox: string) => `Nível em ${mailbox}`,
    levels: {
      off: 'Desligado',
      low: 'Baixo',
      normal: 'Normal',
      high: 'Alto',
    },
    hints: {
      off: 'Nada vai sozinho para o spam.',
      low: 'Só com muitos sinais, ou de um remetente que você já marcou.',
      normal: 'Com sinais fortes ou vários fracos.',
      high: 'Com poucos sinais. Confira o spam de vez em quando.',
    },
    saved: (mailbox: string) => `Nível de ${mailbox} salvo.`,
  },
  retention: {
    title: 'Limpeza automática',
    description:
      'Escolha depois de quanto tempo a lixeira e o spam de cada caixa se esvaziam. O prazo conta de quando a mensagem entrou na pasta. O que for apagado não volta, a não ser por um backup.',
    shared: 'O prazo vale para todas as pessoas que acessam a caixa.',
    folders: { trash: 'Apagar o que está na lixeira', spam: 'Apagar o que está no spam' },
    never: 'Nunca',
    days: (total: number) => `Depois de ${total.toString()} dias`,
    confirmTitle: (count: number) =>
      count === 1 ? 'Apagar 1 mensagem?' : `Apagar ${count.toLocaleString('pt-BR')} mensagens?`,
    confirmMessage: {
      trash: (count: number, mailbox: string, days: number) =>
        `${count === 1 ? 'Ela está' : 'Elas estão'} na lixeira de ${mailbox} há mais de ${days.toString()} dias. A limpeza começa em alguns minutos e não pode ser desfeita.`,
      spam: (count: number, mailbox: string, days: number) =>
        `${count === 1 ? 'Ela está' : 'Elas estão'} no spam de ${mailbox} há mais de ${days.toString()} dias. A limpeza começa em alguns minutos e não pode ser desfeita.`,
    },
    confirm: 'Apagar',
    saved: (mailbox: string) => `Prazo de ${mailbox} salvo.`,
  },
  importMail: {
    title: 'Importar mensagens',
    description:
      'Traga para uma caixa as mensagens de outro serviço, em arquivos .mbox ou .eml. Repetir o mesmo arquivo não duplica nada.',
    takeout:
      'Do Gmail: peça só "E-mail" no Google Takeout, extraia o arquivo compactado que ele entrega e escolha aqui o .mbox. As pastas, as não lidas e as com estrela são mantidas.',
    mailbox: 'Caixa de destino',
    folder: 'Pasta',
    folderHint: 'Só para as mensagens que não dizem de qual pasta vieram.',
    folders: { archive: 'Arquivadas', inbox: 'Caixa de entrada' },
    files: 'Arquivos',
    prompt: 'Solte os arquivos aqui ou clique para escolher',
    remove: (file: string) => `Remover ${file}`,
    removed: (file: string) => `${file} removido`,
    added: (total: number) =>
      total === 1
        ? '1 arquivo adicionado'
        : `${total.toLocaleString('pt-BR')} arquivos adicionados`,
    start: 'Importar',
    stop: 'Parar',
    progressLabel: 'Quanto do arquivo já foi lido',
    keepOpen: 'Você pode usar outras telas do Andoriko, mas não feche nem recarregue esta aba.',
    status: {
      running: (mailbox: string) => `Importando para ${mailbox}`,
      done: (mailbox: string) => `Importação para ${mailbox} concluída`,
      stopped: (mailbox: string) => `A importação para ${mailbox} parou`,
    },
    reasons: {
      cancelled: 'Escolha o mesmo arquivo para continuar de onde parou.',
      connection:
        'O servidor não respondeu. Confira a conexão e escolha o mesmo arquivo para continuar de onde parou.',
      compressed: 'O arquivo está compactado. Extraia o .zip ou .tgz e escolha o .mbox de dentro.',
      access: 'A caixa não aceitou as mensagens. Confira se você ainda tem acesso a ela.',
      file: 'O arquivo não pôde ser lido. Confira se ele ainda existe e escolha-o de novo.',
    },
    imported: (total: number) =>
      total === 1
        ? '1 mensagem importada'
        : `${total.toLocaleString('pt-BR')} mensagens importadas`,
    duplicate: (total: number) => `${total.toLocaleString('pt-BR')} já estavam na caixa`,
    skipped: (total: number) =>
      `${total.toLocaleString('pt-BR')} já tinham sido lidas na tentativa anterior`,
    draft: (total: number) => `${total.toLocaleString('pt-BR')} rascunhos ficaram de fora`,
    problems: (total: number) => `${total.toLocaleString('pt-BR')} não puderam ser importadas`,
    problemsHeading: 'Ver as que não entraram',
    problem: {
      too_large: (position: number, file: string) =>
        `Mensagem ${position.toString()} de ${file}: passa de 35 MB`,
      unreadable: (position: number, file: string) =>
        `Mensagem ${position.toString()} de ${file}: não é um e-mail válido`,
    },
  },
  exportMail: {
    title: 'Exportar mensagens',
    description:
      'Baixe uma caixa inteira em um arquivo .mbox, que o Thunderbird, o Apple Mail e outros programas abrem. Vão as recebidas e as enviadas, com os anexos, inclusive as do spam e da lixeira.',
    limits: 'Rascunhos, mensagens agendadas e quem estava em cópia oculta não vão.',
    download: 'Exportar',
    downloadOne: (mailbox: string) => `Exportar a caixa ${mailbox}`,
  },
  signatures: {
    title: 'Assinaturas',
    description:
      'Vai no fim do que você escreve, conforme a caixa do remetente. Em uma caixa compartilhada, cada pessoa tem a sua.',
    save: 'Salvar',
    saved: 'Assinatura salva.',
    tooLong: 'A assinatura está longa demais. Encurte o texto.',
  },
  appearance: {
    title: 'Aparência e idioma',
    theme: 'Tema',
    light: 'Claro',
    system: 'Sistema',
    dark: 'Escuro',
    language: 'Idioma',
    languageFailed:
      'Não foi possível carregar este idioma agora. Ele será usado na próxima vez que você abrir o Andoriko.',
    keyboard: 'Teclado',
    shortcuts: 'Atalhos de uma tecla',
    shortcutsHint:
      'Por exemplo, E arquiva e / busca. Aperte ? para ver todos. Ctrl+K continua valendo com esta opção desligada.',
  },
  sharedFile: {
    title: 'Arquivo enviado por e-mail',
    loading: 'Abrindo o link',
    details: (size: string, date: string) =>
      `${size}. Disponível até ${date}. Só baixe se você conhece quem enviou.`,
    download: 'Baixar arquivo',
    invalidHeading: 'Link vencido ou incompleto',
    invalidDescription: 'Confira se o endereço foi copiado inteiro ou peça outro a quem enviou.',
    failedHeading: 'Não foi possível abrir o link',
    failedDescription: 'Verifique sua conexão e tente novamente.',
  },
  notFound: {
    title: 'Página não encontrada',
    description: 'O endereço pode ter mudado ou estar incompleto.',
  },
};

export type Messages = typeof ptBr;
