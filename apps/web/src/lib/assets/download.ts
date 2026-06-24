function extensionFromUrl(url: string, fallback: string): string {
  try {
    const path = new URL(url).pathname;
    const ext = path.split('.').pop()?.split('?')[0]?.toLowerCase();
    if (ext && /^[a-z0-9]{1,5}$/.test(ext)) return `.${ext}`;
  } catch {
    /* relative URLs */
    const match = url.match(/\.([a-z0-9]{1,5})(?:[?#]|$)/i);
    if (match) return `.${match[1].toLowerCase()}`;
  }
  return fallback;
}

export async function downloadAssetUrl(url: string, filename: string): Promise<void> {
  try {
    const res = await fetch(url, { referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(objectUrl);
  } catch {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  }
}

export async function downloadAssetUrlWithDefaultName(
  url: string,
  basename: string,
  fallbackExt: string,
): Promise<void> {
  const ext = extensionFromUrl(url, fallbackExt);
  const stem = basename.replace(/\.[a-z0-9]+$/i, '');
  await downloadAssetUrl(url, `${stem}${ext}`);
}
