// The msgpack subset Hyperliquid hashes for an L1 action, byte-identical to
// Python's msgpack.packb (the reference SDK): maps in insertion order, the
// smallest integer encoding, str8 allowed. No floats: every number on the
// wire is an integer, and prices and sizes are strings.

export type Packable = null | boolean | number | bigint | string | Packable[] | { [k: string]: Packable | undefined };

export function pack(v: Packable): Uint8Array {
  const out: number[] = [];
  write(v, out);
  return Uint8Array.from(out);
}

function u(out: number[], n: number, bytes: number) {
  for (let i = bytes - 1; i >= 0; i--) out.push(Number((BigInt(n) >> BigInt(i * 8)) & 0xffn));
}

function int(out: number[], v: bigint) {
  if (v >= 0n) {
    if (v < 128n) out.push(Number(v));
    else if (v < 256n) (out.push(0xcc), u(out, Number(v), 1));
    else if (v < 65536n) (out.push(0xcd), u(out, Number(v), 2));
    else if (v < 4294967296n) (out.push(0xce), u(out, Number(v), 4));
    else if (v < 18446744073709551616n) {
      out.push(0xcf);
      for (let i = 7; i >= 0; i--) out.push(Number((v >> BigInt(i * 8)) & 0xffn));
    } else throw new Error('integer too large');
    return;
  }
  if (v >= -32n) out.push(Number(v + 256n));
  else if (v >= -128n) (out.push(0xd0), out.push(Number(v + 256n)));
  else if (v >= -32768n) (out.push(0xd1), u(out, Number(v + 65536n), 2));
  else if (v >= -2147483648n) (out.push(0xd2), u(out, Number(v + 4294967296n), 4));
  else throw new Error('integer too small');
}

function write(v: Packable, out: number[]) {
  if (v === null) return void out.push(0xc0);
  if (v === true) return void out.push(0xc3);
  if (v === false) return void out.push(0xc2);
  if (typeof v === 'bigint') return int(out, v);
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error(`not an integer: ${v}`);
    return int(out, BigInt(v));
  }
  if (typeof v === 'string') {
    const b = new TextEncoder().encode(v);
    const n = b.length;
    if (n < 32) out.push(0xa0 | n);
    else if (n < 256) out.push(0xd9, n);
    else if (n < 65536) (out.push(0xda), u(out, n, 2));
    else (out.push(0xdb), u(out, n, 4));
    for (const x of b) out.push(x);
    return;
  }
  if (Array.isArray(v)) {
    const n = v.length;
    if (n < 16) out.push(0x90 | n);
    else if (n < 65536) (out.push(0xdc), u(out, n, 2));
    else (out.push(0xdd), u(out, n, 4));
    for (const x of v) write(x, out);
    return;
  }
  const entries = Object.entries(v).filter(([, x]) => x !== undefined) as [string, Packable][];
  const n = entries.length;
  if (n < 16) out.push(0x80 | n);
  else if (n < 65536) (out.push(0xde), u(out, n, 2));
  else (out.push(0xdf), u(out, n, 4));
  for (const [k, x] of entries) {
    write(k, out);
    write(x, out);
  }
}
