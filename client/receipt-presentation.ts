export function receiptMoney(value: string | number | null | undefined) {
  if (value == null) return 'No definido';
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return 'Importe no disponible';
  const [, sign, integer, fraction = ''] = match;
  return (
    sign + '$ ' + integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + fraction.padEnd(2, '0')
  );
}
export const displayReceiptNumber = (value: string) => value.padStart(6, '0');
export function receiptDateTime(value: string) {
  // The API returns MySQL wall time without an offset. Preserve it without timezone conversion.
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  return match
    ? match[3] + '/' + match[2] + '/' + match[1] + ' · ' + match[4] + ':' + match[5]
    : value;
}
