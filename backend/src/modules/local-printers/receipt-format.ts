// A 58 mm roll normally has about 48 mm (136 pt) of printable width.
export const RECEIPT_BODY_PT = 136;
const rightTab = '\\tqr\\tx' + (RECEIPT_BODY_PT - 2) * 20;
const styles = {
  store: '\\qc\\b\\fs26',
  title: '\\qc\\fs19\\sb35',
  pickup: '\\qc\\b\\fs36\\sb60',
  meta: '\\qc\\fs17\\sb22',
  rule: '\\qc\\fs12\\sb45\\sa25',
  previous: '\\qr\\strike\\fs17',
  address: '\\fs17\\sb18',
  footer: '\\qc\\fs18\\sb14',
  product: '\\b\\fs20\\sb64',
  detail: '\\fs17\\li65\\sb12',
  price: '\\fs18\\sb18' + rightTab,
  amount: '\\b\\fs22\\sb24' + rightTab,
  note: '\\fs18\\sb40',
} as const;

export type ReceiptLine = [keyof typeof styles, string, string?];
export type PrintableReceipt = { receipt: string; rtf?: string };

function printable(value: string) {
  return value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
}

function escapeRtf(text: string) {
  // RTF uses signed UTF-16 units, including both halves of a surrogate pair.
  return text.replace(/[\\{}]|[^\x20-\x7e]/g, char => {
    const code = char.charCodeAt(0);
    return code < 128 ? '\\' + char : '\\u' + (code > 32767 ? code - 65536 : code) + '?';
  });
}

export function formatReceipt(lines: ReceiptLine[]): PrintableReceipt {
  const plain: string[] = [], rich: string[] = [];
  for (const [style, label, amount] of lines) {
    const text = printable(label);
    const value = amount === undefined ? undefined : printable(amount);
    plain.push(value === undefined ? text : text + '    ' + value);
    const content = escapeRtf(text) + (value === undefined ? '' : '\\tab ' + escapeRtf(value));
    rich.push('\\pard\\plain\\f0' + styles[style] + ' ' + content);
  }
  return {
    receipt: plain.join('\n'),
    rtf: '{\\rtf1\\ansi\\deff0\\uc1{\\fonttbl{\\f0\\fswiss Arial;}}\n' + rich.join('\\par\n') + '}',
  };
}

// Jobs already in the queue may contain a plain-text receipt from an older API.
export function readStoredReceipt(stored: string): PrintableReceipt {
  if (stored.startsWith('{"receipt":')) {
    try {
      const result = JSON.parse(stored);
      if (typeof result.receipt === 'string' && typeof result.rtf === 'string') return { receipt: result.receipt, rtf: result.rtf };
    } catch { /* A legacy store name can start with the same characters. */ }
  }
  return { receipt: stored };
}
