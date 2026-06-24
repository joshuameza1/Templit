/** Props for rendering remote generation URLs in the browser (Atlas OSS blocks Referer hotlinks). */
export function assetPreviewProps(url: string): {
  src: string;
  referrerPolicy: 'no-referrer';
} {
  return {
    src: url,
    referrerPolicy: 'no-referrer',
  };
}

export function isSupabaseRunAssetUrl(url: string): boolean {
  return url.includes('/storage/v1/object/public/run-assets/');
}
