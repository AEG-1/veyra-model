'use strict';

// Capture the descriptor primitives before any caller-owned Proxy trap can
// mutate same-realm intrinsics during canonicalization.
const IS_ARRAY = Array.isArray;
const OBJECT_KEYS = Object.keys;
const OBJECT_CREATE = Object.create;
const GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const DEFINE_OWN_PROPERTY = Object.defineProperty;
const JSON_STRINGIFY = JSON.stringify;
const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const TYPE_ERROR = TypeError;
const MAX_STABLE_ARRAY_LENGTH = 0xFFFFFFFF;

function defineOwnArrayValue(array, index, value) {
  DEFINE_OWN_PROPERTY(array, String(index), {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}

function hasOwnDataValue(descriptor) {
  return descriptor !== undefined
    && GET_OWN_PROPERTY_DESCRIPTOR(descriptor, 'value') !== undefined;
}

function readStableArrayLength(array) {
  const descriptor = GET_OWN_PROPERTY_DESCRIPTOR(array, 'length');
  if (!hasOwnDataValue(descriptor)
      || !NUMBER_IS_SAFE_INTEGER(descriptor.value)
      || descriptor.value < 0
      || descriptor.value > MAX_STABLE_ARRAY_LENGTH) {
    throw new TYPE_ERROR('Array length must be a bounded nonnegative own-data safe integer');
  }
  return descriptor.value;
}

function stableValue(x) {
  if (IS_ARRAY(x)) {
    const normalized = [];
    const length = readStableArrayLength(x);
    for (let index = 0; index < length; index += 1) {
      const descriptor = GET_OWN_PROPERTY_DESCRIPTOR(x, String(index));
      // Preserve the existing own-data boundary: sparse, inherited and
      // accessor-backed slots serialize as JSON null without invoking getters.
      // Materialize every slot as own data. Leaving a hole here would make
      // JSON.stringify read Array.prototype[index], allowing a page getter
      // to rewrite canonical JSON after the descriptor snapshot.
      defineOwnArrayValue(
        normalized,
        index,
        hasOwnDataValue(descriptor) ? stableValue(descriptor.value) : null
      );
    }
    // Preserve the exact source length, including all/trailing holes, without
    // consulting the potentially poisoned page Array prototype.
    DEFINE_OWN_PROPERTY(normalized, 'length', {
      value: length,
      writable: true,
      enumerable: false,
      configurable: false
    });
    return normalized;
  }
  if (x && typeof x === 'object') {
    const keys = OBJECT_KEYS(x);
    // Insertion-sort the dense own-key array without consulting page-owned
    // Array.prototype methods or invoking inherited numeric setters.
    for (let index = 1; index < keys.length; index += 1) {
      const currentDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(keys, String(index));
      const current = currentDescriptor.value;
      let insertionIndex = index;
      while (insertionIndex > 0) {
        const previousDescriptor = GET_OWN_PROPERTY_DESCRIPTOR(keys, String(insertionIndex - 1));
        if (!(previousDescriptor.value > current)) break;
        DEFINE_OWN_PROPERTY(keys, String(insertionIndex), {
          value: previousDescriptor.value, enumerable: true, writable: true, configurable: true
        });
        insertionIndex -= 1;
      }
      DEFINE_OWN_PROPERTY(keys, String(insertionIndex), {
        value: current, enumerable: true, writable: true, configurable: true
      });
    }
    const normalized = OBJECT_CREATE(null);
    // Do not hand an Array to Object.fromEntries here: browser pages can
    // replace Array.prototype[Symbol.iterator] before lazy Engine loading.
    // Indexed insertion keeps this deterministic canonicalizer usable in
    // that same-realm environment without changing sorted-key JSON output.
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      normalized[key] = stableValue(x[key]);
    }
    return normalized;
  }
  return x;
}

function stable(x) { return JSON_STRINGIFY(stableValue(x)); }

function digest(value) {
  // Browser-safe SHA-256 so the learning contracts can be embedded in both
  // the Node headless automator and the existing browser runtime.
  const input = typeof value === 'string' ? value : stable(value);
  const bytes = new TextEncoder().encode(input);
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const bitLen=bytes.length*8, total=Math.ceil((bytes.length+9)/64)*64, data=new Uint8Array(total);data.set(bytes);data[bytes.length]=0x80;
  const view=new DataView(data.buffer);view.setUint32(total-8,Math.floor(bitLen/0x100000000));view.setUint32(total-4,bitLen>>>0);
  const rotr=(x,n)=>(x>>>n)|(x<<(32-n)), w=new Uint32Array(64);
  for(let off=0;off<total;off+=64){for(let i=0;i<16;i++)w[i]=view.getUint32(off+i*4);for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2],s0=rotr(a,7)^rotr(a,18)^(a>>>3),s1=rotr(b,17)^rotr(b,19)^(b>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0;}
    let a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];for(let i=0;i<64;i++){const S1=rotr(e,6)^rotr(e,11)^rotr(e,25),ch=(e&f)^(~e&g),t1=(h+S1+ch+K[i]+w[i])>>>0,S0=rotr(a,2)^rotr(a,13)^rotr(a,22),maj=(a&b)^(a&c)^(b&c),t2=(S0+maj)>>>0;h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}H[0]=(H[0]+a)>>>0;H[1]=(H[1]+b)>>>0;H[2]=(H[2]+c)>>>0;H[3]=(H[3]+d)>>>0;H[4]=(H[4]+e)>>>0;H[5]=(H[5]+f)>>>0;H[6]=(H[6]+g)>>>0;H[7]=(H[7]+h)>>>0;
  }
  let output = '';
  for (let index = 0; index < H.length; index += 1) {
    output += H[index].toString(16).padStart(8, '0');
  }
  return output;
}

function sha256Hex(value) { return digest(value); }

module.exports = Object.freeze({ sha256Hex, stableValue, stable });
