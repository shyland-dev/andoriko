import {
  CONFIRMATION_LINK_HOURS,
  RESET_LINK_MINUTES,
  type RecoveryEmailRequest,
} from '@andoriko/contracts';

interface EmailContent {
  subject: string;
  text: string;
}

interface EmailTexts {
  confirm: (link: string) => EmailContent;
  reset: (link: string) => EmailContent;
}

const paragraphs = (...lines: string[]) => lines.join('\n\n');

/** O que o Andoriko escreve por conta própria. Sem nome nem e-mail de entrada de ninguém. */
export const EMAIL_TEXTS: Record<RecoveryEmailRequest['locale'], EmailTexts> = {
  'pt-BR': {
    confirm: (link) => ({
      subject: 'Confirme seu e-mail de recuperação',
      text: paragraphs(
        'Este endereço foi informado como e-mail de recuperação de uma conta do Andoriko. Para confirmar, abra:',
        link,
        `O link vale por ${CONFIRMATION_LINK_HOURS.toString()} horas. Se não foi você, ignore esta mensagem: nada muda sem a confirmação.`,
      ),
    }),
    reset: (link) => ({
      subject: 'Trocar a senha do Andoriko',
      text: paragraphs(
        'Alguém pediu para trocar a senha da sua conta do Andoriko. Para escolher outra, abra:',
        link,
        `O link vale por ${RESET_LINK_MINUTES.toString()} minutos e uma vez só. Se não foi você, ignore esta mensagem: a senha continua a mesma.`,
      ),
    }),
  },
  en: {
    confirm: (link) => ({
      subject: 'Confirm your recovery email',
      text: paragraphs(
        'This address was given as the recovery email of an Andoriko account. To confirm it, open:',
        link,
        `The link works for ${CONFIRMATION_LINK_HOURS.toString()} hours. If this was not you, ignore this message: nothing changes without the confirmation.`,
      ),
    }),
    reset: (link) => ({
      subject: 'Change your Andoriko password',
      text: paragraphs(
        'Someone asked to change the password of your Andoriko account. To choose another one, open:',
        link,
        `The link works once, for ${RESET_LINK_MINUTES.toString()} minutes. If this was not you, ignore this message: the password stays the same.`,
      ),
    }),
  },
};
