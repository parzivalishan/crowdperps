// Recipient checks, without viem, so the Send form stays light until Review.
// The EIP-55 checksum is checked with keccak at Review time (viem getAddress
// throws on a bad one); here a mixed-case address is only shape-checked.

export function recipientError(to: string, from: string | null): string | null {
  const t = to.trim();
  if (!t) return null;
  if (!/^0x[0-9a-fA-F]{40}$/.test(t)) return 'That is not an EVM address (0x and 40 hex characters).';
  if (from && t.toLowerCase() === from.toLowerCase()) return 'That is this wallet’s own address.';
  if (/^0x0{40}$/i.test(t)) return 'That is the zero address; anything sent there is lost.';
  return null;
}
