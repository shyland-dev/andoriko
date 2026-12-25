/** O navegador baixa sozinho, com progresso, sem o arquivo passar pela memória da página. */
export function startDownload(document: Document, url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  link.click();
}
