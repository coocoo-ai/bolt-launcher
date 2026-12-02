import { createHash } from 'crypto'

// Offline accounts get a UUID made from the name, the same way the game itself does it.
export function offlineUuid(name: string): string {
  const bytes = createHash('md5').update(`OfflinePlayer:${name}`).digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x30 // version 3
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant
  return bytes.toString('hex')
}
