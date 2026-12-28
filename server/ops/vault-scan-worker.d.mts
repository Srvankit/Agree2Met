export interface ClamScanResult {
  status: 'CLEAN' | 'INFECTED' | 'SCAN_ERROR';
  detail: string;
}

export function scanBufferWithClamAv(
  buffer: Buffer,
  options?: { host?: string; port?: number; timeoutMs?: number },
): Promise<ClamScanResult>;

export function processPendingItem(
  item: {
    id: string;
    quarantineKey: string;
    cleanKey: string;
    mimeType?: string;
    sha256: string;
  },
  deps: {
    s3: unknown;
    bucket: string;
    scanFn: (buf: Buffer) => Promise<ClamScanResult>;
    reportFn: (docId: string, payload: Record<string, unknown>) => Promise<void>;
  },
): Promise<{ id: string; status: string; reason?: string }>;
