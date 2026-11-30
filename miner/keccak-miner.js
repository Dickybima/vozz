/*
 * VOZZ proof-of-work core: a keccak-256 search specialised for the VozzToken puzzle
 *
 *     keccak256(abi.encodePacked(bytes32 challenge, address miner, uint256 nonce)) <= target
 *
 * The 84-byte message fits in one keccak block, so each attempt is a single keccak-f[1600].
 * Plain JS, no dependencies: loaded by miner/worker.js (importScripts) and by the tests (vm).
 *
 * Nonce layout (32 bytes, big-endian): 24 random bytes per job | 4-byte outer counter |
 * 4-byte inner counter. Each worker gets its own random prefix, so workers never overlap.
 */
var VozzKeccak = (function () {
  // Round constants as [lo, hi] 32-bit halves.
  var RC = [
    1, 0, 32898, 0, 32906, 2147483648, 2147516416, 2147483648, 32907, 0, 2147483649, 0,
    2147516545, 2147483648, 32777, 2147483648, 138, 0, 136, 0, 2147516425, 0, 2147483658, 0,
    2147516555, 0, 139, 2147483648, 32905, 2147483648, 32771, 2147483648, 32770, 2147483648,
    128, 2147483648, 32778, 0, 2147483658, 2147483648, 2147516545, 2147483648, 32896, 2147483648,
    2147483649, 0, 2147516424, 2147483648,
  ];
  // Rotation offsets indexed by lane x + 5y.
  var ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
  // Pi: lane i moves to PI[i].
  var PI = new Array(25);
  for (var x = 0; x < 5; x++) for (var y = 0; y < 5; y++) PI[x + 5 * y] = y + 5 * ((2 * x + 3 * y) % 5);

  var C = new Int32Array(10);
  var B = new Int32Array(50);

  function f1600(s) {
    for (var r = 0; r < 48; r += 2) {
      var i, x, lo, hi, n;
      // theta
      for (x = 0; x < 5; x++) {
        C[2 * x] = s[2 * x] ^ s[2 * x + 10] ^ s[2 * x + 20] ^ s[2 * x + 30] ^ s[2 * x + 40];
        C[2 * x + 1] = s[2 * x + 1] ^ s[2 * x + 11] ^ s[2 * x + 21] ^ s[2 * x + 31] ^ s[2 * x + 41];
      }
      for (x = 0; x < 5; x++) {
        var a = ((x + 1) % 5) * 2, b = ((x + 4) % 5) * 2;
        var dlo = C[b] ^ ((C[a] << 1) | (C[a + 1] >>> 31));
        var dhi = C[b + 1] ^ ((C[a + 1] << 1) | (C[a] >>> 31));
        for (var y = 0; y < 50; y += 10) { s[2 * x + y] ^= dlo; s[2 * x + y + 1] ^= dhi; }
      }
      // rho + pi
      for (i = 0; i < 25; i++) {
        lo = s[2 * i]; hi = s[2 * i + 1]; n = ROT[i];
        var j = 2 * PI[i];
        if (n === 0) { B[j] = lo; B[j + 1] = hi; }
        else if (n < 32) { B[j] = (lo << n) | (hi >>> (32 - n)); B[j + 1] = (hi << n) | (lo >>> (32 - n)); }
        else if (n === 32) { B[j] = hi; B[j + 1] = lo; }
        else { n -= 32; B[j] = (hi << n) | (lo >>> (32 - n)); B[j + 1] = (lo << n) | (hi >>> (32 - n)); }
      }
      // chi
      for (var row = 0; row < 50; row += 10) {
        for (x = 0; x < 5; x++) {
          var p = row + 2 * x, q = row + 2 * ((x + 1) % 5), t = row + 2 * ((x + 2) % 5);
          s[p] = B[p] ^ (~B[q] & B[t]);
          s[p + 1] = B[p + 1] ^ (~B[q + 1] & B[t + 1]);
        }
      }
      // iota
      s[0] ^= RC[r]; s[1] ^= RC[r + 1];
    }
  }

  function hexToBytes(hex, len) {
    hex = String(hex).replace(/^0x/, "");
    if (hex.length > len * 2) throw new Error("hex too long");
    hex = hex.padStart(len * 2, "0");
    var out = new Uint8Array(len);
    for (var i = 0; i < len; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function bytesToHex(b) {
    var s = "0x";
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16);
    return s;
  }

  // Absorbs `msg` (<= 135 bytes) into a fresh state with keccak (0x01) padding.
  function absorb(msg) {
    var block = new Uint8Array(136);
    block.set(msg);
    block[msg.length] ^= 0x01;
    block[135] ^= 0x80;
    var s = new Int32Array(50);
    for (var i = 0; i < 34; i++) {
      s[i] = block[4 * i] | (block[4 * i + 1] << 8) | (block[4 * i + 2] << 16) | (block[4 * i + 3] << 24);
    }
    return s;
  }

  function digestBytes(s) {
    var out = new Uint8Array(32);
    for (var i = 0; i < 8; i++) {
      var w = s[i];
      out[4 * i] = w & 255; out[4 * i + 1] = (w >>> 8) & 255; out[4 * i + 2] = (w >>> 16) & 255; out[4 * i + 3] = w >>> 24;
    }
    return out;
  }

  /** keccak256 of a short byte array (<= 135 bytes). Used by tests. */
  function keccak256(bytes) {
    var s = absorb(bytes);
    f1600(s);
    return bytesToHex(digestBytes(s));
  }

  var bswap = function (w) { return ((w & 255) << 24) | ((w & 0xff00) << 8) | ((w >>> 8) & 0xff00) | (w >>> 24); };

  /**
   * Creates a search job. `next(count)` tries `count` nonces and returns the winning
   * nonce as 0x-hex (32 bytes) or null. `hashes` counts attempts so far.
   */
  function createJob(challengeHex, minerHex, targetHex, prefixBytes) {
    var msg = new Uint8Array(84);
    msg.set(hexToBytes(challengeHex, 32), 0);
    msg.set(hexToBytes(minerHex, 20), 32);
    msg.set(prefixBytes.subarray(0, 24), 52);
    var target = hexToBytes(targetHex, 32);
    var targetTop = ((target[0] << 24) | (target[1] << 16) | (target[2] << 8) | target[3]) >>> 0;
    var outer = 0, inner = 0;
    var base = null;
    var s = new Int32Array(50);

    function rebase() {
      msg[76] = outer >>> 24; msg[77] = (outer >>> 16) & 255; msg[78] = (outer >>> 8) & 255; msg[79] = outer & 255;
      msg[80] = msg[81] = msg[82] = msg[83] = 0;
      base = absorb(msg); // lane 10 lo (bytes 80..83) holds the inner counter
    }
    rebase();

    function meets(d) {
      for (var i = 0; i < 32; i++) { if (d[i] < target[i]) return true; if (d[i] > target[i]) return false; }
      return true;
    }

    var job = {
      hashes: 0,
      next: function (count) {
        for (var k = 0; k < count; k++) {
          s.set(base);
          s[20] = bswap(inner);
          f1600(s);
          var top = bswap(s[0]) >>> 0;
          if (top <= targetTop && (top < targetTop || meets(digestBytes(s)))) {
            var nonce = msg.slice(52, 84);
            nonce[80 - 52] = inner >>> 24; nonce[81 - 52] = (inner >>> 16) & 255; nonce[82 - 52] = (inner >>> 8) & 255; nonce[83 - 52] = inner & 255;
            job.hashes += k + 1;
            inner = (inner + 1) >>> 0;
            if (inner === 0) { outer = (outer + 1) >>> 0; rebase(); }
            return bytesToHex(nonce);
          }
          inner = (inner + 1) >>> 0;
          if (inner === 0) { outer = (outer + 1) >>> 0; rebase(); }
        }
        job.hashes += count;
        return null;
      },
    };
    return job;
  }

  return { keccak256: keccak256, createJob: createJob, hexToBytes: hexToBytes, bytesToHex: bytesToHex };
})();
if (typeof module !== "undefined") module.exports = VozzKeccak;
