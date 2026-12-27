import { useRef, type ChangeEvent, type PointerEvent } from 'react';
import { ArrowLeft, PenLine, Trash2, Type, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export type SignatureMode = 'Draw' | 'Type' | 'Upload';

export interface SignatureCaptureProps {
  signerName: string;
  documentTitle: string;
  mode: SignatureMode;
  typed: string;
  signature: string;
  identityNotice: string;
  signatureRecordNotice: string;
  busy: boolean;
  onModeChange: (mode: SignatureMode) => void;
  onTypedChange: (value: string) => void;
  onSignatureChange: (dataUrl: string) => void;
  onFileError: (msg: string) => void;
  onBack: () => void;
  onSubmit: () => void;
}

/**
 * Supports strictly the 3 backend-validated signature methods: Draw, Type, Upload.
 * Never persists signatures across sessions or auto-generates signature graphics.
 */
export function SignatureCapture({
  signerName,
  documentTitle,
  mode,
  typed,
  signature,
  identityNotice,
  signatureRecordNotice,
  busy,
  onModeChange,
  onTypedChange,
  onSignatureChange,
  onFileError,
  onBack,
  onSubmit,
}: SignatureCaptureProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const getCanvasPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((e.clientX - rect.left) * 700) / rect.width,
      y: ((e.clientY - rect.top) * 180) / rect.height,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true;
    lastPointRef.current = getCanvasPoint(e);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const current = getCanvasPoint(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!current || !lastPointRef.current || !ctx || !canvasRef.current) return;

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(current.x, current.y);
    ctx.stroke();

    lastPointRef.current = current;
    onSignatureChange(canvasRef.current.toDataURL('image/png'));
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 700, 180);
    }
    onSignatureChange('');
  };

  const handleUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 300 * 1024) {
      onFileError('Choose a PNG or JPEG image smaller than 300 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => onSignatureChange(String(reader.result));
    reader.readAsDataURL(file);
  };

  const submitDisabled = busy || (mode === 'Type' ? typed.trim().length < 2 : !signature);

  return (
    <section className="space-y-6 rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] sm:p-8">
      <div className="space-y-1 border-b border-border pb-4">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
          Apply your electronic signature
        </h1>
        <p className="text-[13px] text-muted-foreground">
          Signing as <strong className="font-medium text-foreground">{signerName}</strong> ·{' '}
          <strong className="font-medium text-foreground">{documentTitle}</strong>
        </p>
      </div>

      <Tabs
        value={mode}
        onValueChange={(next) => {
          onModeChange(next as SignatureMode);
        }}
        className="space-y-4"
      >
        <TabsList className="grid w-full grid-cols-3 sm:w-auto sm:inline-flex">
          <TabsTrigger value="Draw" className="gap-1.5">
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            Draw
          </TabsTrigger>
          <TabsTrigger value="Type" className="gap-1.5">
            <Type className="h-3.5 w-3.5" aria-hidden="true" />
            Type
          </TabsTrigger>
          <TabsTrigger value="Upload" className="gap-1.5">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload
          </TabsTrigger>
        </TabsList>

        <TabsContent value="Draw" className="space-y-3">
          <div className="overflow-hidden rounded-lg border-2 border-dashed border-border bg-white">
            <canvas
              ref={canvasRef}
              width={700}
              height={180}
              aria-label="Draw your signature"
              className="block h-[160px] w-full cursor-crosshair touch-none sm:h-[180px]"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Using a keyboard or screen reader?{' '}
              <button
                type="button"
                className="font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                onClick={() => onModeChange('Type')}
              >
                Switch to typed signature
              </button>
            </span>
            <Button type="button" variant="outline" size="sm" onClick={clearCanvas}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear canvas
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="Type" className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="typed-signature-input">Type your full name</Label>
            <Input
              id="typed-signature-input"
              value={typed}
              placeholder={signerName}
              onChange={(e) => onTypedChange(e.target.value)}
              className="bg-surface"
            />
          </div>
          <div className="flex min-h-[120px] items-center justify-center rounded-lg border border-border bg-white px-6 py-4 text-center">
            <span className="font-serif text-3xl italic tracking-tight text-slate-900 sm:text-4xl break-words">
              {typed.trim() || signerName}
            </span>
          </div>
        </TabsContent>

        <TabsContent value="Upload" className="space-y-3">
          {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
            <div
              role="status"
              data-testid="demo-signature-upload-disabled"
              className="rounded-lg border border-dashed border-border-strong bg-subtle/40 px-4 py-6 text-center text-xs text-muted-foreground"
            >
              Signature image upload is disabled in the public demonstration. Use Draw or Type to
              preview the simulated workflow.
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="upload-signature-input">
                Upload signature image (PNG/JPEG, max 300 KB)
              </Label>
              <Input
                id="upload-signature-input"
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleUpload}
                className="bg-surface"
              />
            </div>
          )}
          {signature && (
            <div className="space-y-2">
              <div className="flex min-h-[110px] items-center justify-center rounded-lg border border-border bg-white p-4">
                <img
                  src={signature}
                  alt="Uploaded signature preview"
                  className="max-h-24 max-w-full object-contain"
                />
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSignatureChange('')}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove image
                </Button>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <div className="space-y-2 rounded-lg border border-border bg-subtle/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <p>{identityNotice}</p>
        <p>{signatureRecordNotice}</p>
      </div>

      <div className="flex flex-col-reverse gap-2.5 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to document
        </Button>
        <Button type="button" disabled={submitDisabled} onClick={onSubmit}>
          {busy ? 'Signing…' : 'Confirm & sign'}
        </Button>
      </div>
    </section>
  );
}
