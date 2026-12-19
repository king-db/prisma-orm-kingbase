import { runtime } from './connection'

export function normalizeBytesResult(value: unknown): unknown {
  if (ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  }
  if (typeof value !== 'string') return value
  if (/^0x/i.test(value)) return Buffer.from(value.slice(2), 'hex')

  // Extension types can use BYTEA's hex or escape format without receiving
  // the driver's BYTEA parser. Reuse it without changing global parsers.
  return runtime.types.getTypeParser(17, 'text')(value)
}

export function normalizeTimeTz(value: string): string {
  return value.replace(/[+-]\d{2}(?::\d{2})?$/, '')
}

export function normalizeMoney(value: string): string {
  // Preserve precision. Refuse ambiguous locale formats instead of silently
  // turning a decimal separator into a thousands separator.
  const amount = value.replace(/[\s\p{Sc}]/gu, '').replace(/^\((.+)\)$/, '-$1')
  if (/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amount)) return amount.replaceAll(',', '')
  if (/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(amount)) return amount.replaceAll('.', '').replace(',', '.')
  return value
}
