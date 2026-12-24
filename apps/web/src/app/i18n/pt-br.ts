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
