/**
 * A file name every browser keeps: some drop a name with letters outside ASCII and save the file as "download", so
 * Norwegian letters are spelled out (Årsoppgjør → Arsoppgjor, Mørkved → Morkved) and other accents are removed.
 */
export function safeFileName(name: string): string {
  const map: Record<string, string> = { æ: 'ae', Æ: 'Ae', ø: 'o', Ø: 'O', å: 'a', Å: 'A' };
  return name.replace(/[æÆøØåÅ]/g, (c) => map[c]).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '-').replace(/[\\/:*?"<>|]/g, '-').trim() || 'download';
}

/** Hands the browser a text file to save (a backup, a CSV, a protocol draft). Nothing leaves the device. */
export function downloadText(name: string, text: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: safeFileName(name) }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
