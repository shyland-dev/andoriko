import { MAX_IMAGE_WIDTH } from '@andoriko/contracts';

export interface LocalImage {
  url: string;
  /** Largura em que ela sai na mensagem. */
  width: number;
}

const readUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(reader.result as string);
    };
    reader.onerror = () => {
      reject(new Error('O arquivo não pôde ser lido'));
    };
    // A política de segurança da página não aceita `blob:`.
    reader.readAsDataURL(file);
  });

/** Devolve `undefined` se o navegador não conseguir mostrar o arquivo como imagem. */
export async function decodeImage(file: File): Promise<HTMLImageElement | undefined> {
  try {
    const image = new Image();
    image.src = await readUrl(file);
    await image.decode();
    return image;
  } catch {
    return undefined;
  }
}

export async function readImage(file: File): Promise<LocalImage | undefined> {
  const image = await decodeImage(file);
  return (
    image && {
      url: image.src,
      width: Math.max(1, Math.min(image.naturalWidth, MAX_IMAGE_WIDTH)),
    }
  );
}
