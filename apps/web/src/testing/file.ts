/** Arquivo entregue em pedaços do tamanho pedido. O jsdom não tem `File.stream()`. */
export function fileOf(text: string, chunk = 1_000_000): File {
  const bytes = new TextEncoder().encode(text);
  const file = new File([bytes], 'caixa.mbox', { lastModified: 5 });
  file.stream = () =>
    new ReadableStream({
      start(controller) {
        for (let start = 0; start < bytes.length; start += chunk) {
          controller.enqueue(bytes.slice(start, start + chunk));
        }
        controller.close();
      },
    });
  return file;
}
