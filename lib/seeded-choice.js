// MT19937 with CPython's nonnegative integer init_by_array and _randbelow.
// Kept local so response selection needs neither Python nor shared random state.
export function seededChoice(values, seed) {
  if (!values.length) throw new RangeError('Não há alternativas de resposta.');
  let value = BigInt(seed); if (value < 0n) value = -value;
  const keys = [];
  do { keys.push(Number(value & 0xffffffffn)); value >>= 32n; } while (value);
  const mt = new Uint32Array(624);
  mt[0] = 19650218;
  for (let i = 1; i < 624; i++) mt[i] = (Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i) >>> 0;
  let i = 1, j = 0;
  for (let k = Math.max(624, keys.length); k; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + keys[j] + j) >>> 0;
    i++; j++;
    if (i >= 624) { mt[0] = mt[623]; i = 1; }
    if (j >= keys.length) j = 0;
  }
  for (let k = 623; k; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
    i++; if (i >= 624) { mt[0] = mt[623]; i = 1; }
  }
  mt[0] = 0x80000000;
  let index = 624;
  function next() {
    if (index >= 624) {
      for (let n = 0; n < 624; n++) {
        const y = ((mt[n] & 0x80000000) | (mt[(n + 1) % 624] & 0x7fffffff)) >>> 0;
        mt[n] = mt[(n + 397) % 624] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
      }
      index = 0;
    }
    let y = mt[index++];
    y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return y >>> 0;
  }
  const bits = Math.floor(Math.log2(values.length)) + 1;
  let chosen;
  do { chosen = next() >>> (32 - bits); } while (chosen >= values.length);
  return values[chosen];
}
