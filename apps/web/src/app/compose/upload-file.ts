export interface UploadOptions {
  headers: Record<string, string>;
  /** De 0 a 1. */
  onProgress: (progress: number) => void;
  signal: AbortSignal;
}

/** Envia um arquivo. O `HttpClient` usa `fetch`, que não conta quanto já subiu. */
export function uploadFile(
  url: string,
  file: File,
  { headers, onProgress, signal }: UploadOptions,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => {
      reject(new Error(`O arquivo não subiu: ${request.status.toString()}`));
    };
    request.open('PUT', url);
    request.responseType = 'json';
    Object.entries(headers).forEach(([name, value]) => {
      request.setRequestHeader(name, value);
    });
    request.upload.onprogress = ({ loaded, total }) => {
      if (total > 0) onProgress(loaded / total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve(request.response);
      else fail();
    };
    request.onerror = fail;
    request.onabort = fail;
    signal.addEventListener('abort', () => {
      request.abort();
    });
    request.send(file);
  });
}
