export interface EasypaisaDetectionResult {
  detected: boolean;
  verified: boolean;
  transactionId: string;
  amountPkr: number;
  expectedAmountPkr: number;
  recipientNumber: string;
  recipientMatched: boolean;
  senderAccount?: string;
  statusLabel?: string;
  verificationSource: 'easypaisa_api' | 'clipboard_sms' | 'receipt_screenshot' | 'manual_tid';
  summary: string;
  verificationToken?: string;
}

export function normalizePkMobileDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0092') && digits.length >= 13) {
    return `0${digits.slice(4)}`;
  }
  if (digits.startsWith('92') && digits.length >= 12) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith('3') && digits.length === 10) {
    return `0${digits}`;
  }
  return digits;
}

export function formatPkMobileDisplay(raw: string): string {
  const norm = normalizePkMobileDigits(raw);
  if (norm.length === 11 && norm.startsWith('03')) {
    return `${norm.slice(0, 4)} ${norm.slice(4)}`;
  }
  return norm || '03261999102';
}

export async function readPaymentClipboardWithPermission(): Promise<{
  ok: boolean;
  text: string;
  error?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
    return {
      ok: false,
      text: '',
      error: 'Automatic clipboard permission is unavailable in this browser. Paste your Easypaisa SMS or upload receipt screenshot below.',
    };
  }
  try {
    const text = await navigator.clipboard.readText();
    return { ok: true, text: String(text || '').trim() };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'NotAllowedError'
        ? 'Clipboard permission was declined. Please allow clipboard access or paste your Easypaisa SMS / upload receipt below.'
        : 'Could not read clipboard automatically. Paste your Easypaisa SMS confirmation or upload receipt screenshot below.';
    return { ok: false, text: '', error: message };
  }
}

export function compressReceiptImageFile(file: File): Promise<{
  base64Data: string;
  mimeType: string;
  previewDataUrl: string;
}> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select an image screenshot (PNG, JPG, WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the receipt image.'));
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 1) * scale));
        const targetH = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const fallbackMatch = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
          if (!fallbackMatch) {
            reject(new Error('Unsupported receipt format.'));
            return;
          }
          resolve({
            mimeType: fallbackMatch[1],
            base64Data: fallbackMatch[2],
            previewDataUrl: dataUrl,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedUrl = canvas.toDataURL('image/jpeg', 0.85);
        const m = /^data:([^;]+);base64,(.+)$/.exec(compressedUrl);
        if (!m) {
          reject(new Error('Could not process receipt screenshot.'));
          return;
        }
        resolve({
          mimeType: m[1],
          base64Data: m[2],
          previewDataUrl: compressedUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function detectEasypaisaAdvancePayment(params: {
  permissionGranted: boolean;
  expectedAmountPkr: number;
  expectedRecipientNumber: string;
  senderMobile?: string;
  transactionId?: string;
  confirmationText?: string;
  receiptBase64?: string;
  receiptMimeType?: string;
  sourceHint?: 'clipboard_sms' | 'receipt_screenshot' | 'manual_tid';
}): Promise<EasypaisaDetectionResult> {
  const resp = await fetch('/api/payments/easypaisa/detect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    result?: EasypaisaDetectionResult;
  };

  if (!resp.ok || !data.ok || !data.result) {
    throw new Error(
      data.message ||
        'Could not automatically verify the Easypaisa transfer. Check the TID, recipient (03261999102), and amount.'
    );
  }

  return data.result;
}
