import { networkInterfaces } from 'node:os';

export function localAddresses(): string[] {
  const found = new Set<string>();
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      const octets = entry.address.split('.').map(Number);
      if (octets.length !== 4) continue;
      if (octets[0] === 10 || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
          (octets[0] === 192 && octets[1] === 168) || (octets[0] === 169 && octets[1] === 254)) found.add(entry.address);
    }
  }
  return [...found].sort().concat('127.0.0.1');
}
