'use strict';
/* QR Code local para ativação do autenticador (TOTP).
   Gera o QR no próprio navegador: a chave secreta nunca sai do aparelho
   nem é enviada a serviço externo. Modo byte, correção de erro M,
   versões 1 a 10 (suficiente para URLs otpauth://). */
(function (global) {
  var ECC_PER_BLOCK_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  var NUM_BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var ALIGNMENT = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
  ];

  function otpauthUrl(secret, issuer, account) {
    var label = encodeURIComponent(issuer) + ':' + encodeURIComponent(account || issuer);
    return 'otpauth://totp/' + label +
      '?secret=' + encodeURIComponent(String(secret || '').replace(/\s+/g, '')) +
      '&issuer=' + encodeURIComponent(issuer) +
      '&algorithm=SHA1&digits=6&period=30';
  }

  function rawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function dataCapacityBits(ver) {
    return rawDataModules(ver) -
      ECC_PER_BLOCK_M[ver] * NUM_BLOCKS_M[ver] * 8;
  }

  function utf8Bytes(text) {
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.codePointAt(i);
      if (c > 0xFFFF) i++;
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      else if (c < 0x10000) bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      else bytes.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 0x3F), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
    }
    return bytes;
  }

  function reedSolomonDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (var j = 0; j < degree; j++) {
      for (var k = 0; k < result.length; k++) {
        result[k] = gfMultiply(result[k], root);
        if (k + 1 < result.length) result[k] ^= result[k + 1];
      }
      root = gfMultiply(root, 0x02);
    }
    return result;
  }
  function reedSolomonRemainder(data, divisor) {
    var result = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ result.shift();
      result.push(0);
      divisor.forEach(function (coef, i) {
        result[i] ^= gfMultiply(coef, factor);
      });
    });
    return result;
  }
  function gfMultiply(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >> 7) * 0x11D);
      if (((y >> i) & 1) !== 0) z ^= x;
    }
    return z;
  }

  function encodeDataCodewords(bytes, ver) {
    var capacityBits = dataCapacityBits(ver);
    var bits = [];
    function appendBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    appendBits(0x4, 4); // modo byte
    appendBits(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { appendBits(b, 8); });
    appendBits(0, Math.min(4, capacityBits - bits.length));
    appendBits(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < capacityBits; pad ^= 0xEC ^ 0x11) appendBits(pad, 8);
    var codewords = [];
    for (var i = 0; i < bits.length; i += 8) {
      var byte = 0;
      for (var j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }
    return codewords;
  }

  function interleaveWithEcc(data, ver) {
    var numBlocks = NUM_BLOCKS_M[ver];
    var eccLen = ECC_PER_BLOCK_M[ver];
    var rawCodewords = Math.floor(rawDataModules(ver) / 8);
    var numShortBlocks = numBlocks - rawCodewords % numBlocks;
    var shortBlockLen = Math.floor(rawCodewords / numBlocks);
    var blocks = [];
    var divisor = reedSolomonDivisor(eccLen);
    var k = 0;
    for (var i = 0; i < numBlocks; i++) {
      var datLen = shortBlockLen - eccLen + (i >= numShortBlocks ? 1 : 0);
      var block = data.slice(k, k + datLen);
      k += datLen;
      var ecc = reedSolomonRemainder(block, divisor);
      if (i < numShortBlocks) block.push(0);
      blocks.push(block.concat(ecc));
    }
    var result = [];
    for (var col = 0; col < blocks[0].length; col++) {
      blocks.forEach(function (block, row) {
        if (col !== shortBlockLen - eccLen || row >= numShortBlocks) result.push(block[col]);
      });
    }
    return result;
  }

  function buildMatrix(text) {
    var bytes = utf8Bytes(text);
    var ver = 0;
    for (var v = 1; v <= 10; v++) {
      var needed = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8;
      if (needed <= dataCapacityBits(v)) { ver = v; break; }
    }
    if (!ver) return null;
    var size = ver * 4 + 17;
    var modules = [];
    var isFunction = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Array(size).fill(false));
      isFunction.push(new Array(size).fill(false));
    }
    function setFunction(x, y, dark) {
      if (0 <= x && x < size && 0 <= y && y < size) {
        modules[y][x] = dark;
        isFunction[y][x] = true;
      }
    }
    // Temporização
    for (var i = 0; i < size; i++) {
      setFunction(6, i, i % 2 === 0);
      setFunction(i, 6, i % 2 === 0);
    }
    // Padrões de localização
    function finder(x, y) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFunction(x + dx, y + dy, dist !== 2 && dist !== 4);
        }
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    // Alinhamento
    var align = ALIGNMENT[ver];
    align.forEach(function (ay) {
      align.forEach(function (ax) {
        var skip = (ax === align[0] && ay === align[0]) ||
          (ax === align[0] && ay === align[align.length - 1]) ||
          (ax === align[align.length - 1] && ay === align[0]);
        if (skip) return;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            setFunction(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      });
    });
    // Bits de formato (máscara 0) e versão: reserva primeiro
    drawFormatBits(0);
    if (ver >= 7) drawVersionBits();
    function drawFormatBits(mask) {
      var data = 0 /* nível M = 00 */ << 3 | mask;
      var rem = data;
      for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
      var bits = (data << 10 | rem) ^ 0x5412;
      var getBit = function (n) { return ((bits >>> n) & 1) !== 0; };
      for (var i = 0; i <= 5; i++) setFunction(8, i, getBit(i));
      setFunction(8, 7, getBit(6));
      setFunction(8, 8, getBit(7));
      setFunction(7, 8, getBit(8));
      for (var j = 9; j < 15; j++) setFunction(14 - j, 8, getBit(j));
      for (var k = 0; k < 8; k++) setFunction(size - 1 - k, 8, getBit(k));
      for (var m = 8; m < 15; m++) setFunction(8, size - 15 + m, getBit(m));
      setFunction(8, size - 8, true);
    }
    function drawVersionBits() {
      var rem = ver;
      for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
      var bits = ver << 12 | rem;
      for (var j = 0; j < 18; j++) {
        var dark = ((bits >>> j) & 1) !== 0;
        setFunction(size - 11 + j % 3, Math.floor(j / 3), dark);
        setFunction(Math.floor(j / 3), size - 11 + j % 3, dark);
      }
    }
    // Dados com máscara 0: escurece onde (x + y) é par
    var codewords = interleaveWithEcc(encodeDataCodewords(bytes, ver), ver);
    var bitIndex = 0;
    var totalBits = codewords.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var yy = upward ? size - 1 - vert : vert;
          if (!isFunction[yy][x]) {
            var dark = false;
            if (bitIndex < totalBits) {
              dark = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0;
              bitIndex++;
            }
            if ((x + yy) % 2 === 0) dark = !dark;
            modules[yy][x] = dark;
          }
        }
      }
    }
    drawFormatBits(0);
    if (ver >= 7) drawVersionBits();
    return { version: ver, size: size, modules: modules };
  }

  function svgFor(text, pixelSize) {
    var qr = buildMatrix(text);
    if (!qr) return '';
    var border = 4;
    var dim = qr.size + border * 2;
    var path = '';
    qr.modules.forEach(function (row, y) {
      row.forEach(function (dark, x) {
        if (dark) path += 'M' + (x + border) + ' ' + (y + border) + 'h1v1h-1z';
      });
    });
    var px = pixelSize || 220;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px +
      '" viewBox="0 0 ' + dim + ' ' + dim + '" role="img" aria-label="QR Code para ativar o autenticador" ' +
      'style="background:#fff;border-radius:8px;max-width:100%;height:auto">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="#fff"/>' +
      '<path d="' + path + '" fill="#000"/></svg>';
  }

  /* Desenha o QR dentro do elemento. Retorna true se conseguiu. */
  function render(element, options) {
    if (!element || !options || !options.secret) return false;
    var url = options.otpauthUrl || otpauthUrl(options.secret, options.issuer || 'Certus', options.account);
    var svg = svgFor(url, options.size || 220);
    if (!svg) return false;
    element.innerHTML = svg;
    return true;
  }

  var api = { otpauthUrl: otpauthUrl, svgFor: svgFor, render: render, _buildMatrix: buildMatrix };
  global.CertusTotpQr = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
