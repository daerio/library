import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  X,
  Camera,
  Image as ImageIcon,
  Loader2,
  SwitchCamera,
  CheckCircle2,
  AlertCircle,
  ScanBarcode,
  RefreshCw,
} from 'lucide-react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { booksApi, lookupApi } from '../api';
import { BookCover } from './BookCover';
import { useI18n } from '../i18n';
import { BOOK_GENRES, type Book, type LookupEdition } from '../types';
import { cleanIsbn, formatIsbn, isValidBookIsbn } from '../utils/isbn';
import { loadImageBitmap } from '../utils/image';

interface IsbnScannerModalProps {
  onClose: () => void;
  onQuickSaved: (book: Book) => void;
  onPickOtherEdition: (edition: LookupEdition) => void;
  onOpenFormManualIsbn: (isbn: string) => void;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => NativeBarcodeDetector;
  }
}

function createBarcodeReader(): BrowserMultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

async function decodeIsbnFromImageFile(file: File): Promise<string | null> {
  const bitmap = await loadImageBitmap(file);

  const tryClose = () => {
    if ('close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  };

  try {
    // 1. Native BarcodeDetector (fast & very reliable on Android Chrome)
    if (typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function') {
      try {
        const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8'] });
        const detected = await detector.detect(bitmap);
        for (const item of detected) {
          const cleaned = cleanIsbn(item.rawValue ?? '');
          if (isValidBookIsbn(cleaned)) return cleaned;
        }
      } catch {
        // Fall through to ZXing multi-pass
      }
    }

    // 2. Multi-pass ZXing decoding on canvas
    const reader = createBarcodeReader();
    const srcW = bitmap.width;
    const srcH = bitmap.height;

    const tryCanvas = (canvas: HTMLCanvasElement): string | null => {
      try {
        const result = reader.decodeFromCanvas(canvas);
        const cleaned = cleanIsbn(result.getText());
        if (cleaned.length >= 10) return cleaned;
      } catch {
        // Not found in this pass
      }
      return null;
    };

    // Build resized base canvas (max 1600px)
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const baseW = Math.max(1, Math.round(srcW * scale));
    const baseH = Math.max(1, Math.round(srcH * scale));
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = baseW;
    baseCanvas.height = baseH;
    const baseCtx = baseCanvas.getContext('2d');
    if (!baseCtx) return null;
    baseCtx.drawImage(bitmap, 0, 0, baseW, baseH);

    // Pass A: Full image
    const hitA = tryCanvas(baseCanvas);
    if (hitA) return hitA;

    // Pass B: Center horizontal band (phone photos often frame barcode centrally)
    const cropCanvas = document.createElement('canvas');
    const cropY = Math.round(baseH * 0.2);
    const cropH = Math.max(1, Math.round(baseH * 0.6));
    cropCanvas.width = baseW;
    cropCanvas.height = cropH;
    const cropCtx = cropCanvas.getContext('2d');
    if (cropCtx) {
      cropCtx.drawImage(baseCanvas, 0, cropY, baseW, cropH, 0, 0, baseW, cropH);
      const hitB = tryCanvas(cropCanvas);
      if (hitB) return hitB;
    }

    // Pass C: High-contrast grayscale
    const contrastCanvas = document.createElement('canvas');
    contrastCanvas.width = baseW;
    contrastCanvas.height = baseH;
    const contrastCtx = contrastCanvas.getContext('2d');
    if (contrastCtx) {
      contrastCtx.filter = 'grayscale(1) contrast(1.8)';
      contrastCtx.drawImage(baseCanvas, 0, 0);
      const hitC = tryCanvas(contrastCanvas);
      if (hitC) return hitC;
    }

    // Pass D: Rotated 90 degrees (portrait/vertical barcodes)
    const rotCanvas = document.createElement('canvas');
    rotCanvas.width = baseH;
    rotCanvas.height = baseW;
    const rotCtx = rotCanvas.getContext('2d');
    if (rotCtx) {
      rotCtx.translate(baseH / 2, baseW / 2);
      rotCtx.rotate(Math.PI / 2);
      rotCtx.drawImage(baseCanvas, -baseW / 2, -baseH / 2);
      const hitD = tryCanvas(rotCanvas);
      if (hitD) return hitD;
    }

    return null;
  } finally {
    tryClose();
  }
}

export function IsbnScannerModal({
  onClose,
  onQuickSaved,
  onPickOtherEdition,
  onOpenFormManualIsbn,
}: IsbnScannerModalProps) {
  const { t, displayGenre, displayFormat, displayLanguage } = useI18n();
  const canUseCamera =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  const [tab, setTab] = useState<'camera' | 'photo'>(canUseCamera ? 'camera' : 'photo');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceIndex, setActiveDeviceIndex] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [manualIsbn, setManualIsbn] = useState('');
  const [scannedIsbn, setScannedIsbn] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [results, setResults] = useState<LookupEdition[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const [selectedGenre, setSelectedGenre] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledCodeRef = useRef(false);
  const cameraPhotoInputRef = useRef<HTMLInputElement>(null);
  const galleryPhotoInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore
    }
    controlsRef.current = null;
  }, []);

  const performLookup = useCallback(
    async (rawIsbn: string) => {
      const cleaned = cleanIsbn(rawIsbn);
      if (cleaned.length !== 10 && cleaned.length !== 13) {
        setLookupError(
          t(
            'Det tolkade värdet var inte ett giltigt ISBN-10 eller ISBN-13.',
            'The decoded value was not a valid ISBN-10 or ISBN-13.'
          )
        );
        return;
      }
      stopCamera();
      setScannedIsbn(cleaned);
      setLookingUp(true);
      setLookupError(null);
      setResults([]);
      setSavedTitle(null);

      try {
        const res = await lookupApi.byIsbn(cleaned);
        setResults(res.editions);
        const detectedGenre = res.editions.find((e) => e.genre)?.genre ?? '';
        if (detectedGenre) setSelectedGenre(detectedGenre);
        if (res.editions.length === 0) {
          setLookupError(
            t(
              `Hittade ingen träff för ISBN ${formatIsbn(cleaned)} i Libris, Open Library eller Google Books.`,
              `No match found for ISBN ${formatIsbn(cleaned)} in Libris, Open Library, or Google Books.`
            )
          );
        }
      } catch (err) {
        setLookupError(err instanceof Error ? err.message : t('Kunde inte slå upp ISBN.', 'Could not look up ISBN.'));
      } finally {
        setLookingUp(false);
      }
    },
    [stopCamera, t]
  );

  // Start / stop live camera when on camera tab and no ISBN has been captured yet
  useEffect(() => {
    if (tab !== 'camera' || scannedIsbn || !canUseCamera) {
      stopCamera();
      return;
    }

    let cancelled = false;
    handledCodeRef.current = false;
    setCameraError(null);

    async function start() {
      if (!videoRef.current) return;
      try {
        const reader = createBarcodeReader();
        const available = await BrowserMultiFormatReader.listVideoInputDevices();
        if (cancelled) return;
        setDevices(available);

        // Prefer rear camera when listing devices
        let selectedDeviceId: string | undefined;
        if (available.length > 0) {
          const rearIdx = available.findIndex((d) =>
            /back|rear|environment|bak/i.test(d.label)
          );
          const idx =
            activeDeviceIndex < available.length
              ? activeDeviceIndex === 0 && rearIdx >= 0
                ? rearIdx
                : activeDeviceIndex
              : 0;
          selectedDeviceId = available[idx]?.deviceId;
        }

        const controls = await reader.decodeFromVideoDevice(
          selectedDeviceId,
          videoRef.current,
          (result) => {
            if (cancelled || handledCodeRef.current || !result) return;
            const cleaned = cleanIsbn(result.getText());
            if (isValidBookIsbn(cleaned)) {
              handledCodeRef.current = true;
              if (navigator.vibrate) navigator.vibrate(60);
              performLookup(cleaned);
            }
          }
        );

        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (/notallowed|permission|denied/i.test(msg)) {
          setCameraError(
            t(
              'Kameratillstånd nekades. Tillåt kameran i webbläsaren eller använd "Skanna från foto".',
              'Camera permission denied. Allow camera access in your browser or use "Scan from photo".'
            )
          );
        } else {
          setCameraError(
            t(
              'Kunde inte starta live-kameran (detta kräver HTTPS på mobil). Prova "Skanna från foto" istället!',
              'Could not start live camera (this requires HTTPS on mobile). Try "Scan from photo" instead!'
            )
          );
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [tab, scannedIsbn, canUseCamera, activeDeviceIndex, performLookup, stopCamera, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, stopCamera]);

  async function handlePhotoSelected(file: File | undefined | null) {
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const code = await decodeIsbnFromImageFile(file);
      if (!code) {
        setPhotoError(
          t(
            'Kunde inte läsa någon streckkod i bilden. Prova att ta en skarpare bild närmare streckkoden med bra ljus.',
            'Could not detect a barcode in that image. Try a sharper, closer photo in good lighting.'
          )
        );
        return;
      }
      await performLookup(code);
    } catch {
      setPhotoError(t('Kunde inte bearbeta bilden.', 'Could not process the image.'));
    } finally {
      setPhotoBusy(false);
    }
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = cleanIsbn(manualIsbn);
    if (cleaned.length !== 10 && cleaned.length !== 13) {
      setLookupError(t('Ange 10 eller 13 siffror.', 'Please enter 10 or 13 digits.'));
      return;
    }
    performLookup(cleaned);
  }

  async function handleQuickSave(edition: LookupEdition, idx: number) {
    setSavingIdx(idx);
    setLookupError(null);
    try {
      const { book } = await booksApi.create({
        title: edition.title,
        subtitle: edition.subtitle,
        authors: edition.authors,
        genre: selectedGenre || edition.genre || '',
        isbn13: edition.isbn13,
        isbn10: edition.isbn10,
        workKey: edition.workKey,
        editionLabel: edition.editionLabel,
        format: edition.format,
        publisher: edition.publisher,
        publishYear: edition.publishYear,
        publishPlace: edition.publishPlace,
        language: edition.language,
        pages: edition.pages,
        translator: edition.translator,
        illustrator: edition.illustrator,
        openlibraryEditionKey: edition.openlibraryEditionKey,
        coverUrl: edition.coverUrl,
      });
      setSavedTitle(book.title);
      onQuickSaved(book);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : t('Kunde inte spara boken.', 'Could not save the book.'));
    } finally {
      setSavingIdx(null);
    }
  }

  function resetScanner() {
    setScannedIsbn(null);
    setResults([]);
    setLookupError(null);
    setPhotoError(null);
    setSavedTitle(null);
    setManualIsbn('');
    handledCodeRef.current = false;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-bg)] backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={() => {
        stopCamera();
        onClose();
      }}
    >
      <div
        className="w-full sm:max-w-xl max-h-[94vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[var(--bg-canvas)] shadow-2xl border border-[var(--border-stone)] overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[var(--bg-surface)] border-b border-[var(--border-stone)]">
          <div className="flex items-center gap-2">
            <ScanBarcode className="h-5 w-5 text-[var(--accent)]" />
            <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
              {t('Skanna ISBN / Streckkod', 'Scan ISBN / Barcode')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label={t('Stäng', 'Close')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-muted)] text-[var(--ink-secondary)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 space-y-4">
          {!scannedIsbn ? (
            <>
              {/* Tabs */}
              <div className="flex rounded-lg bg-[var(--bg-muted)] p-1">
                <button
                  type="button"
                  onClick={() => setTab('camera')}
                  className={`flex-1 py-2 text-xs sm:text-sm font-medium rounded-md transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'camera'
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  {t('Live-kamera', 'Live camera')}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('photo')}
                  className={`flex-1 py-2 text-xs sm:text-sm font-medium rounded-md transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'photo'
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <ImageIcon className="h-4 w-4" />
                  {t('Skanna från foto', 'Scan from photo')}
                </button>
              </div>

              {tab === 'camera' ? (
                <div className="space-y-3">
                  {!canUseCamera || cameraError ? (
                    <div className="rounded-xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] p-4 text-sm text-[var(--accent-soft-ink)] space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
                        <div>
                          <div className="font-semibold">
                            {t('Live-kamera kunde inte startas', 'Could not start live camera')}
                          </div>
                          <p className="mt-1 text-xs text-[var(--accent-soft-ink)] opacity-90">
                            {cameraError ??
                              t(
                                'Live-kamera kräver HTTPS på mobil. Använd fliken "Skanna från foto" nedan för att ta ett foto på streckkoden istället!',
                                'Live camera requires HTTPS on mobile. Use the "Scan from photo" tab below to take a picture of the barcode instead!'
                              )}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('photo')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] text-white px-3.5 py-2 text-xs font-medium cursor-pointer"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        {t('Byt till Skanna från foto', 'Switch to Scan from photo')}
                      </button>
                    </div>
                  ) : (
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-black">
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="h-full w-full object-cover"
                      />
                      {/* Viewfinder guide */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="w-4/5 h-28 rounded-xl border-2 border-amber-300/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] flex items-center justify-center">
                          <div className="w-full h-[2px] bg-amber-400/80 animate-pulse" />
                        </div>
                      </div>

                      {devices.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setActiveDeviceIndex((i) => (i + 1) % devices.length)}
                          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/65 hover:bg-black/80 text-white px-3 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          <SwitchCamera className="h-3.5 w-3.5" />
                          {t('Byt kamera', 'Switch camera')}
                        </button>
                      )}
                    </div>
                  )}
                  <p className="text-center text-xs text-[var(--ink-secondary)]">
                    {t(
                      'Rikta kameran mot streckkoden (ISBN) på bokens baksida.',
                      'Point the camera at the barcode (ISBN) on the back of the book.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-[var(--bg-surface)] border border-dashed border-[var(--border-strong)] p-6 text-center space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-soft-ink)]">
                    {photoBusy ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : (
                      <ScanBarcode className="h-6 w-6" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      {photoBusy
                        ? t('Tolkar streckkod från bilden…', 'Decoding barcode from image…')
                        : t(
                            'Fota streckkoden på bokens baksida',
                            'Photograph the barcode on the back of the book'
                          )}
                    </h3>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)] max-w-sm mx-auto">
                      {t(
                        'Fungerar även utan live-kamera. Håll streckkoden rakt i bra belysning och se till att siffrorna under strecken är skarpa.',
                        'Works even without live camera access. Hold the barcode straight in good lighting and keep the numbers crisp.'
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => cameraPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 px-4 py-2.5 text-sm font-medium text-white cursor-pointer"
                    >
                      <Camera className="h-4 w-4" />
                      {t('Ta foto på streckkod', 'Take barcode photo')}
                    </button>
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => galleryPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] disabled:opacity-60 px-4 py-2.5 text-sm font-medium text-[var(--ink-primary)] cursor-pointer"
                    >
                      <ImageIcon className="h-4 w-4" />
                      {t('Välj bild', 'Choose image')}
                    </button>
                  </div>

                  {photoError && (
                    <div className="rounded-lg bg-[var(--danger-soft)] border border-[var(--danger-soft-border)] px-3 py-2 text-xs text-[var(--danger-ink)] text-left">
                      {photoError}
                    </div>
                  )}

                  <input
                    ref={cameraPhotoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handlePhotoSelected(f);
                    }}
                  />
                  <input
                    ref={galleryPhotoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      handlePhotoSelected(f);
                    }}
                  />
                </div>
              )}

              {/* Manual ISBN fallback */}
              <form
                onSubmit={handleManualSubmit}
                className="pt-3 border-t border-[var(--border-stone)] space-y-2"
              >
                <label className="block text-xs font-medium text-[var(--ink-secondary)]">
                  {t('Eller skriv in ISBN manuellt', 'Or enter ISBN manually')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={manualIsbn}
                    onChange={(e) => setManualIsbn(e.target.value)}
                    placeholder={t('t.ex. 9789113084749', 'e.g. 9780306406157')}
                    className="flex-1 rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#1f312b] hover:bg-[#2a423a] text-white px-4 py-2 text-sm font-medium cursor-pointer"
                  >
                    {t('Slå upp', 'Lookup')}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] px-4 py-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-[var(--ink-muted)] font-semibold">
                    {t('Avläst ISBN', 'Scanned ISBN')}
                  </div>
                  <div className="font-mono text-base font-semibold text-[var(--ink-primary)]">
                    {formatIsbn(scannedIsbn)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetScanner}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-stone)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('Skanna igen', 'Scan again')}
                </button>
              </div>

              {savedTitle && (
                <div className="rounded-xl bg-[var(--sage-soft)] border border-[var(--sage-soft-border)] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sage-soft-ink)]">
                    <CheckCircle2 className="h-5 w-5" />
                    {t(
                      `”${savedTitle}” sparades i ditt bibliotek!`,
                      `“${savedTitle}” was saved to your library!`
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={resetScanner}
                      className="rounded-lg bg-[#245343] hover:bg-[#1b3f33] text-white px-3.5 py-2 text-xs font-medium cursor-pointer"
                    >
                      {t('Skanna nästa bok', 'Scan next book')}
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-lg border border-[var(--sage-soft-border)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--sage-soft-ink)] cursor-pointer"
                    >
                      {t('Klar, visa biblioteket', 'Done, show library')}
                    </button>
                  </div>
                </div>
              )}

              {lookingUp && (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--ink-muted)]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  {t(
                    'Söker i Libris, Open Library och Google Books…',
                    'Searching Libris, Open Library, and Google Books…'
                  )}
                </div>
              )}

              {lookupError && !savedTitle && (
                <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] p-4 space-y-2.5">
                  <p className="text-sm text-[var(--accent-soft-ink)]">{lookupError}</p>
                  <button
                    type="button"
                    onClick={() => onOpenFormManualIsbn(scannedIsbn)}
                    className="rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    {t('Lägg till manuellt med detta ISBN', 'Add manually with this ISBN')}
                  </button>
                </div>
              )}

              {!savedTitle && results.length > 0 && (
                <div className="space-y-3">
                  {results.map((ed, idx) => (
                    <div
                      key={`${ed.isbn13 || idx}-${ed.source}`}
                      className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-4 space-y-3"
                    >
                      <div className="flex gap-3.5">
                        <div className="w-16 shrink-0">
                          <BookCover
                            title={ed.title}
                            authors={ed.authors}
                            coverUrl={ed.coverUrl}
                            size="sm"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-serif-display text-lg font-semibold leading-snug text-[var(--ink-primary)]">
                            {ed.title}
                          </h3>
                          {ed.authors.length > 0 && (
                            <p className="text-xs font-medium text-[var(--accent)]">
                              {ed.authors.join(', ')}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                            {[
                              ed.editionLabel,
                              ed.format ? displayFormat(ed.format) : '',
                              ed.publisher,
                              ed.publishYear,
                              ed.language ? displayLanguage(ed.language) : '',
                              ed.pages ? `${ed.pages} ${t('s.', 'p.')}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') ||
                              t('Saknar upplagedetaljer', 'No edition details')}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={selectedGenre}
                          onChange={(e) => setSelectedGenre(e.target.value)}
                          aria-label={t('Genre', 'Genre')}
                          className="rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs text-[var(--ink-primary)] focus:outline-none cursor-pointer"
                        >
                          <option value="">{t('Genre…', 'Genre…')}</option>
                          {BOOK_GENRES.map((g) => (
                            <option key={g} value={g}>
                              {displayGenre(g)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={savingIdx !== null}
                          onClick={() => handleQuickSave(ed, idx)}
                          className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--ink-primary)] hover:opacity-90 disabled:opacity-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--bg-canvas)] cursor-pointer"
                        >
                          {savingIdx === idx && <Loader2 className="h-4 w-4 animate-spin" />}
                          {t('Spara direkt', 'Quick save')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPickOtherEdition({ ...ed, genre: selectedGenre || ed.genre })}
                          className="rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] px-3 py-2 text-xs sm:text-sm font-medium text-[var(--ink-primary)] cursor-pointer"
                        >
                          {t('Annan upplaga', 'Other edition')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
