const PAIRS = 'ACGTRYMKSWHBVDNXacgtrymkswhbvdnx'
const COMPLEMENTS = 'TGCAYRKMSWDVBHNXtgcayrkmswdvbhnx'

const ASCII_CODES = 128
const ASCII_MASK = ASCII_CODES - 1

const COMPLEMENT_CODES = Uint8Array.from({ length: ASCII_CODES }, (_, code) => {
  const i = PAIRS.indexOf(String.fromCharCode(code))
  return i === -1 ? code : COMPLEMENTS.charCodeAt(i)
})

// Below this length string concatenation beats allocating a byte buffer
const SHORT_STRING = 256

const latin1 = new TextDecoder('latin1')

/** Sequences are ASCII; a wider character comes out masked to 7 bits. */
export function revcom(str: string) {
  const n = str.length
  let out = ''
  if (n < SHORT_STRING) {
    for (let i = n - 1; i >= 0; i--) {
      out += String.fromCharCode(
        COMPLEMENT_CODES[str.charCodeAt(i) & ASCII_MASK]!,
      )
    }
  } else {
    const buf = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      buf[i] = COMPLEMENT_CODES[str.charCodeAt(n - 1 - i) & ASCII_MASK]!
    }
    out = latin1.decode(buf)
  }
  return out
}
