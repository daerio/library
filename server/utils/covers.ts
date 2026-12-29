import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ALLOWED_UPLOAD_FILENAME_RE = /^[a-f0-9-]+\.(jpg|jpeg|png|webp|gif)$/;

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'covers.openlibrary.org',
  'books.google.com',
  'books.googleusercontent.com',
  'lh3.googleusercontent.com',
  'libris.kb.se',
  'image.bokus.com',
  's1.adlibris.com',
]);

const MAX_EXTERNAL_COVER_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 4;

export function isAllowedCoverUrl(rawUrl: string, isRedirect = false): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (!isRedirect && parsed.protocol === 'http:' && host === 'books.google.com') {
      parsed.protocol = 'https:';
    }
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username !== '' || parsed.password !== '') return null;
    if (parsed.port !== '' && parsed.port !== '443') return null;

    const allowedDirect = ALLOWED_EXTERNAL_HOSTS.has(host);
    const allowedArchiveRedirect =
      isRedirect && (host === 'archive.org' || host.endsWith('.archive.org'));
    if (!allowedDirect && !allowedArchiveRedirect) return null;

    return parsed;
  } catch {
    return null;
  }
}

interface DetectedImageType {
  ext: 'jpg' | 'png' | 'webp' | 'gif';
  mime: string;
}

export function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

export function mimeForFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

export function saveCoverBuffer(uploadsDir: string, buffer: Buffer): string {
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new Error('Ogiltig bildfil. Endast JPEG, PNG, WebP och GIF stöds.');
  }
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const fullPath = path.join(uploadsDir, filename);
  const tmpPath = `${fullPath}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, fullPath);
  return filename;
}

export async function downloadExternalCover(uploadsDir: string, rawUrl: string): Promise<string | null> {
  try {
    let currentUrl = isAllowedCoverUrl(rawUrl, false);
    if (!currentUrl) return null;

    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      res = await fetch(currentUrl.toString(), {
        signal: AbortSignal.timeout(6000),
        redirect: 'manual',
        headers: {
          'User-Agent': 'BokhyllanLibrary/1.0',
        },
      });

      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) return null;
        const resolved = new URL(location, currentUrl).toString();
        const nextAllowed = isAllowedCoverUrl(resolved, true);
        if (!nextAllowed) return null;
        currentUrl = nextAllowed;
        continue;
      }
      break;
    }

    if (!res || !res.ok) return null;

    const contentLength = Number(res.headers.get('content-length') ?? 0);
    if (contentLength > MAX_EXTERNAL_COVER_BYTES) return null;

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_EXTERNAL_COVER_BYTES) return null;

    const buffer = Buffer.from(arrayBuf);
    if (!detectImageType(buffer)) return null;

    return saveCoverBuffer(uploadsDir, buffer);
  } catch {
    return null;
  }
}

export function deleteCoverFile(uploadsDir: string, filename: string | null | undefined): void {
  if (!filename || !ALLOWED_UPLOAD_FILENAME_RE.test(filename)) return;
  const fullPath = path.join(uploadsDir, filename);
  try {
    fs.unlinkSync(fullPath);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code !== 'ENOENT') {
      console.warn('[covers] Failed to delete cover file:', filename, code);
    }
  }
}
