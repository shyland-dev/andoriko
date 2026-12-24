/** Textos em português. É a referência: os outros idiomas precisam ter as mesmas chaves. */
export const ptBr = {
  common: {
    retry: 'Tentar novamente',
    backHome: 'Voltar ao início',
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
  },
  signOut: {
    action: 'Sair',
    failed: 'Não foi possível sair. Tente novamente.',
  },
  requestErrors: {
    invalidCredentials: 'E-mail ou senha incorretos.',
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
