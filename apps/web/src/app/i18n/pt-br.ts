/** Textos em português. É a referência: os outros idiomas precisam ter as mesmas chaves. */
export const ptBr = {
  common: {
    retry: 'Tentar novamente',
    backHome: 'Voltar ao início',
    cancel: 'Cancelar',
  },
  shell: {
    navigation: 'Menu',
    openNavigation: 'Abrir menu',
    closeNavigation: 'Fechar menu',
    skipToContent: 'Ir para o conteúdo',
  },
  home: {
    title: 'Início',
    emptyHeading: 'Nenhuma caixa por aqui ainda',
    emptyDescription:
      'O Andoriko está em construção. As caixas de e-mail chegam nas próximas fases.',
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
    recentSignInRequired: 'Por segurança, saia e entre de novo antes de alterar isto.',
    invalidSetupCode: 'Código de configuração incorreto.',
    tooManyAttempts: (minutes: number) =>
      `Muitas tentativas. Tente de novo em ${minutes.toString()} min.`,
    unknown: 'Não foi possível concluir. Tente novamente.',
  },
  unavailable: {
    title: 'Sem resposta do servidor',
    description: 'Não foi possível abrir sua sessão. Verifique sua conexão e tente novamente.',
  },
  appearance: {
    title: 'Aparência e idioma',
    theme: 'Tema',
    light: 'Claro',
    system: 'Sistema',
    dark: 'Escuro',
    language: 'Idioma',
  },
  notFound: {
    title: 'Página não encontrada',
    description: 'O endereço pode ter mudado ou estar incompleto.',
  },
};

export type Messages = typeof ptBr;
