import type { ApiBinaryResponse } from '../api/apiClient';

export function saveDownload(response: ApiBinaryResponse, fallbackName: string) {
  const filename = getFilenameFromContentDisposition(response.contentDisposition) ?? fallbackName;
  const url = URL.createObjectURL(response.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function getFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;

  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim());
    } catch {
      // Use the plain filename when the encoded header is malformed.
    }
  }

  return /filename="([^"]+)"/i.exec(header)?.[1]?.trim()
    ?? /filename=([^;]+)/i.exec(header)?.[1]?.trim()
    ?? null;
}
