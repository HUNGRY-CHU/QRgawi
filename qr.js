/**
 * QRgawi - Pure JavaScript ISO/IEC 18004 QR Code Generator (Versions 1-15, Byte/UTF-8 mode)
 * Zero external dependencies.
 */
(function (global) {
  "use strict";

  const ECL_INFO = {
    L: { index: 0, formatBits: 1 }, // 01
    M: { index: 1, formatBits: 0 }, // 00
    Q: { index: 2, formatBits: 3 }, // 11
    H: { index: 3, formatBits: 2 }, // 10
  };

  // [blockEccLen, numBlocks] for versions 1..15 (index 0 unused)
  const ECC_TABLE = {
    L: [
      null,
      [7, 1], [10, 1], [15, 1], [20, 1], [26, 1],
      [18, 2], [20, 2], [24, 2], [30, 2], [18, 4],
      [20, 4], [24, 4], [26, 4], [30, 4], [22, 6],
    ],
    M: [
      null,
      [10, 1], [16, 1], [26, 1], [18, 2], [24, 2],
      [16, 4], [18, 4], [22, 4], [22, 5], [26, 5],
      [30, 5], [22, 8], [22, 9], [24, 9], [24, 10],
    ],
    Q: [
      null,
      [13, 1], [22, 1], [18, 2], [26, 2], [18, 4],
      [24, 4], [18, 6], [22, 6], [20, 8], [24, 8],
      [28, 8], [26, 10], [24, 12], [20, 16], [30, 12],
    ],
    H: [
      null,
      [17, 1], [28, 1], [22, 2], [16, 4], [22, 4],
      [28, 4], [26, 5], [26, 6], [24, 8], [28, 8],
      [24, 11], [28, 11], [22, 16], [24, 16], [24, 18],
    ],
  };

  const MIN_VERSION = 1;
  const MAX_VERSION = 15;

  // GF(256) with primitive polynomial 0x11D
  const GF_EXP = new Uint8Array(256);
  const GF_LOG = new Uint8Array(256);
  (function initGaloisField() {
    let v = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = v;
      GF_LOG[v] = i;
      v <<= 1;
      if (v & 0x100) v ^= 0x11d;
    }
    GF_EXP[255] = GF_EXP[0];
  })();

  function gfMul(x, y) {
    if (x === 0 || y === 0) return 0;
    return GF_EXP[(GF_LOG[x] + GF_LOG[y]) % 255];
  }

  function rsGeneratorPoly(degree) {
    let poly = new Uint8Array(degree);
    poly[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        poly[j] = gfMul(poly[j], root);
        if (j + 1 < degree) {
          poly[j] ^= poly[j + 1];
        }
      }
      root = gfMul(root, 2);
    }
    return poly;
  }

  function rsComputeRemainder(data, divisor) {
    const result = new Uint8Array(divisor.length);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ result[0];
      for (let j = 0; j < result.length - 1; j++) {
        result[j] = result[j + 1];
      }
      result[result.length - 1] = 0;
      for (let j = 0; j < divisor.length; j++) {
        result[j] ^= gfMul(divisor[j], factor);
      }
    }
    return result;
  }

  function getNumRawDataModules(version) {
    let result = (16 * version + 128) * version + 64;
    if (version >= 2) {
      const numAlign = Math.floor(version / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (version >= 7) {
        result -= 36;
      }
    }
    return result;
  }

  function getNumDataCodewords(version, ecl) {
    const [blockEccLen, numBlocks] = ECC_TABLE[ecl][version];
    return Math.floor(getNumRawDataModules(version) / 8) - blockEccLen * numBlocks;
  }

  function getAlignmentPatternPositions(version) {
    if (version === 1) return [];
    const numAlign = Math.floor(version / 7) + 2;
    const step = version === 32
      ? 26
      : Math.ceil((version * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = version * 4 + 10; result.length < numAlign; pos -= step) {
      result.splice(1, 0, pos);
    }
    return result;
  }

  function encodeUtf8Bytes(text) {
    return new TextEncoder().encode(text);
  }

  function buildDataCodewords(bytes, version, ecl) {
    const dataCapacity = getNumDataCodewords(version, ecl);
    const ccBits = version < 10 ? 8 : 16;
    const neededBits = 4 + ccBits + bytes.length * 8;
    if (neededBits > dataCapacity * 8) {
      return null;
    }

    const bitBuffer = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bitBuffer.push((val >>> i) & 1);
      }
    }

    // Mode indicator: Byte = 0100
    pushBits(0b0100, 4);
    pushBits(bytes.length, ccBits);
    for (let i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }

    // Terminator (up to 4 zero bits)
    const maxBits = dataCapacity * 8;
    const termLen = Math.min(4, maxBits - bitBuffer.length);
    pushBits(0, termLen);

    // Pad to byte boundary
    while (bitBuffer.length % 8 !== 0) {
      bitBuffer.push(0);
    }

    // Convert bits to bytes
    const codewords = new Uint8Array(dataCapacity);
    for (let i = 0; i < bitBuffer.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | bitBuffer[i + j];
      }
      codewords[i >>> 3] = b;
    }

    // Pad codewords alternating 0xEC and 0x11
    let idx = bitBuffer.length >>> 3;
    let padToggle = 0;
    while (idx < dataCapacity) {
      codewords[idx++] = padToggle === 0 ? 0xec : 0x11;
      padToggle ^= 1;
    }

    return codewords;
  }

  function addEccAndInterleave(dataCodewords, version, ecl) {
    const [blockEccLen, numBlocks] = ECC_TABLE[ecl][version];
    const rawCodewords = Math.floor(getNumRawDataModules(version) / 8);
    const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    const shortBlockLen = Math.floor(rawCodewords / numBlocks);

    const rsDivisor = rsGeneratorPoly(blockEccLen);
    const blocks = [];
    let offset = 0;

    for (let i = 0; i < numBlocks; i++) {
      const dataLen = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
      const dat = dataCodewords.slice(offset, offset + dataLen);
      offset += dataLen;
      const ecc = rsComputeRemainder(dat, rsDivisor);
      blocks.push({ dat, ecc });
    }

    const result = new Uint8Array(rawCodewords);
    let outIdx = 0;
    const maxDataLen = shortBlockLen - blockEccLen + (numShortBlocks < numBlocks ? 1 : 0);

    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < blocks[b].dat.length) {
          result[outIdx++] = blocks[b].dat[i];
        }
      }
    }

    for (let i = 0; i < blockEccLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        result[outIdx++] = blocks[b].ecc[i];
      }
    }

    return result;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunctionModule(r, c, dark) {
      modules[r][c] = dark ? 1 : 0;
      isFunction[r][c] = 1;
    }

    // Finder pattern + 1px separator
    function drawFinderPattern(topRow, leftCol) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = topRow + dr;
          const c = leftCol + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          const dark = dist !== 2 && dist !== 4;
          setFunctionModule(r, c, dark);
        }
      }
    }

    drawFinderPattern(0, 0);
    drawFinderPattern(0, size - 7);
    drawFinderPattern(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const dark = i % 2 === 0;
      setFunctionModule(6, i, dark);
      setFunctionModule(i, 6, dark);
    }

    // Alignment patterns
    const alignPos = getAlignmentPatternPositions(version);
    for (let i = 0; i < alignPos.length; i++) {
      for (let j = 0; j < alignPos.length; j++) {
        if (
          (i === 0 && j === 0) ||
          (i === 0 && j === alignPos.length - 1) ||
          (i === alignPos.length - 1 && j === 0)
        ) {
          continue;
        }
        const centerR = alignPos[i];
        const centerC = alignPos[j];
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunctionModule(centerR + dr, centerC + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format information areas + dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFunctionModule(8, i, false);
        setFunctionModule(i, 8, false);
      }
    }
    for (let i = size - 8; i < size; i++) {
      setFunctionModule(8, i, false);
      setFunctionModule(i, 8, false);
    }
    setFunctionModule(size - 8, 8, true);

    // Version information (version >= 7)
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) {
        rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      }
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunctionModule(a, b, dark);
        setFunctionModule(b, a, dark);
      }
    }

    return { size, modules, isFunction };
  }

  function placeCodewords(matrix, allCodewords) {
    const { size, modules, isFunction } = matrix;
    let bitIdx = 0;
    const totalBits = allCodewords.length * 8;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const col = right - j;
          const upward = ((right + 1) & 2) === 0;
          const row = upward ? size - 1 - vert : vert;
          if (!isFunction[row][col] && bitIdx < totalBits) {
            const byteVal = allCodewords[bitIdx >>> 3];
            const bitVal = (byteVal >>> (7 - (bitIdx & 7))) & 1;
            modules[row][col] = bitVal;
            bitIdx++;
          }
        }
      }
    }
  }

  function applyMask(matrix, mask) {
    const { size, modules, isFunction } = matrix;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isFunction[r][c]) continue;
        let invert = false;
        switch (mask) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2 + (r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2 + (r * c) % 3) % 2) === 0; break;
          case 7: invert = (((r + c) % 2 + (r * c) % 3) % 2) === 0; break;
        }
        if (invert) modules[r][c] ^= 1;
      }
    }
  }

  function drawFormatBits(matrix, ecl, mask) {
    const { size, modules } = matrix;
    const data = (ECL_INFO[ecl].formatBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    const bits = ((data << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i++) {
      modules[i][8] = (bits >>> i) & 1;
    }
    modules[7][8] = (bits >>> 6) & 1;
    modules[8][8] = (bits >>> 7) & 1;
    modules[8][7] = (bits >>> 8) & 1;
    for (let i = 9; i < 15; i++) {
      modules[8][14 - i] = (bits >>> i) & 1;
    }

    for (let i = 0; i < 8; i++) {
      modules[8][size - 1 - i] = (bits >>> i) & 1;
    }
    for (let i = 8; i < 15; i++) {
      modules[size - 15 + i][8] = (bits >>> i) & 1;
    }
    modules[size - 8][8] = 1;
  }

  function computePenaltyScore(matrix) {
    const { size, modules } = matrix;
    let penalty = 0;

    // N1: 5+ consecutive same-color modules in row or col
    for (let r = 0; r < size; r++) {
      let runColor = modules[r][0];
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    for (let c = 0; c < size; c++) {
      let runColor = modules[0][c];
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (modules[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // N2: 2x2 blocks of same color
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // N3: finder-like 1:1:3:1:1 patterns with 4 light modules
    function checkN3Line(getVal) {
      for (let i = 0; i <= size - 11; i++) {
        const p1 =
          getVal(i) === 1 && getVal(i + 1) === 0 && getVal(i + 2) === 1 &&
          getVal(i + 3) === 1 && getVal(i + 4) === 1 && getVal(i + 5) === 0 &&
          getVal(i + 6) === 1 && getVal(i + 7) === 0 && getVal(i + 8) === 0 &&
          getVal(i + 9) === 0 && getVal(i + 10) === 0;
        const p2 =
          getVal(i) === 0 && getVal(i + 1) === 0 && getVal(i + 2) === 0 &&
          getVal(i + 3) === 0 && getVal(i + 4) === 1 && getVal(i + 5) === 0 &&
          getVal(i + 6) === 1 && getVal(i + 7) === 1 && getVal(i + 8) === 1 &&
          getVal(i + 9) === 0 && getVal(i + 10) === 1;
        if (p1 || p2) penalty += 40;
      }
    }

    for (let r = 0; r < size; r++) {
      checkN3Line((c) => modules[r][c]);
    }
    for (let c = 0; c < size; c++) {
      checkN3Line((r) => modules[r][c]);
    }

    // N4: Balance of dark modules
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        darkCount += modules[r][c];
      }
    }
    const total = size * size;
    const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
    penalty += k * 10;

    return penalty;
  }

  function generate(text, ecl = "M") {
    if (!ECC_TABLE[ecl]) {
      throw new Error("Invalid error correction level: " + ecl);
    }
    const bytes = encodeUtf8Bytes(text);
    let selectedVersion = -1;
    let dataCodewords = null;

    for (let v = MIN_VERSION; v <= MAX_VERSION; v++) {
      const candidate = buildDataCodewords(bytes, v, ecl);
      if (candidate !== null) {
        selectedVersion = v;
        dataCodewords = candidate;
        break;
      }
    }

    if (selectedVersion === -1) {
      throw new Error("데이터 길이가 너무 깁니다. 텍스트를 줄이거나 오류 복원율을 낮춰 주세요.");
    }

    const allCodewords = addEccAndInterleave(dataCodewords, selectedVersion, ecl);
    const matrix = createMatrix(selectedVersion);
    placeCodewords(matrix, allCodewords);

    let bestMask = 0;
    let bestPenalty = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(matrix, mask);
      drawFormatBits(matrix, ecl, mask);
      const penalty = computePenaltyScore(matrix);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestMask = mask;
      }
      applyMask(matrix, mask); // revert mask
    }

    applyMask(matrix, bestMask);
    drawFormatBits(matrix, ecl, bestMask);

    return {
      version: selectedVersion,
      size: matrix.size,
      ecl,
      mask: bestMask,
      byteLength: bytes.length,
      modules: matrix.modules,
    };
  }

  global.QRgawiEngine = {
    generate,
  };
})(window);
