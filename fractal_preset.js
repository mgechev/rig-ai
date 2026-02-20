// fractal_preset.js

const FRACTAL_MANUFACTURER_ID = [0x00, 0x01, 0x74];

// Decode 8 bytes of 7-bit packed data into 7 bytes of 8-bit data
function decode7Bit(data) {
  const decoded = [];
  let i = 0;
  while (i < data.length) {
    if (i + 1 >= data.length) break;
    const msbByte = data[i];
    i++;

    for (let j = 0; j < 7; j++) {
      if (i >= data.length) break;
      let byte = data[i];
      if ((msbByte >> j) & 1) {
        byte |= 0x80;
      }
      decoded.push(byte);
      i++;
    }
  }
  return Buffer.from(decoded);
}

// Encode 7 bytes of 8-bit data into 8 bytes of 7-bit packed data
function encode7Bit(data) {
  const encoded = [];
  let i = 0;
  while (i < data.length) {
    // Take a chunk of up to 7 bytes
    const chunk = data.subarray(i, Math.min(i + 7, data.length));

    let msbByte = 0;
    const dataBytes = [];

    for (let j = 0; j < chunk.length; j++) {
      const byte = chunk[j];
      if (byte & 0x80) {
        msbByte |= (1 << j);
      }
      dataBytes.push(byte & 0x7F);
    }

    encoded.push(msbByte);
    encoded.push(...dataBytes);
    i += 7;
  }
  return Buffer.from(encoded);
}

function calculateChecksum(dataIncludingF0) {
  // Checksum = (XOR of all bytes including F0) & 0x7F
  let xor = 0;
  for (const b of dataIncludingF0) {
    xor ^= b;
  }
  return xor & 0x7F;
}

function parseSysEx(buffer) {
  let offset = 0;
  const messages = [];
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xF0) { offset++; continue; }
    const start = offset;
    let end = -1;
    for (let i = start + 1; i < buffer.length; i++) {
      if (buffer[i] === 0xF7) { end = i; break; }
    }
    if (end === -1) break;
    messages.push(buffer.subarray(start, end + 1));
    offset = end + 1;
  }
  return messages;
}

class FractalPreset {
  constructor() {
    this.messages = [];
  }

  static fromBuffer(buffer) {
    const preset = new FractalPreset();
    const rawMessages = parseSysEx(buffer);

    for (const msg of rawMessages) {
      // Verify checksum
      const dataForChecksum = msg.subarray(0, msg.length - 2);
      const calcChecksum = calculateChecksum(dataForChecksum);
      const fileChecksum = msg[msg.length - 2];

      if (calcChecksum !== fileChecksum) {
        throw new Error(`Invalid checksum: Expected ${calcChecksum.toString(16)}, Got ${fileChecksum.toString(16)}`);
      }

      // Parse common fields
      const manuf = msg.subarray(1, 4);
      const modelId = msg[4];
      const opcode = msg[5];
      const payload = msg.subarray(6, msg.length - 2);

      // For Opcode 0x78 (Data), decode it?
      // Actually, we should keep it raw for exact roundtrip unless the user wants to inspect.
      // But let's verify decoding works by decoding it here if it's 0x78.
      let decodedPayload = null;
      if (opcode === 0x78) {
        decodedPayload = decode7Bit(payload);
      }

      preset.messages.push({
        manuf,
        modelId,
        opcode,
        payload, // Raw payload (7-bit packed)
        decodedPayload // 8-bit unpacked (if applicable)
      });
    }

    return preset;
  }

  toBuffer() {
    const buffers = [];
    for (const msg of this.messages) {
      const header = [0xF0, ...msg.manuf, msg.modelId, msg.opcode];
      const payload = msg.payload; // Use original raw payload

      const dataIncludingF0 = Buffer.concat([Buffer.from(header), payload]);
      const checksum = calculateChecksum(dataIncludingF0);

      const fullMsg = Buffer.concat([dataIncludingF0, Buffer.from([checksum, 0xF7])]);
      buffers.push(fullMsg);
    }
    return Buffer.concat(buffers);
  }
}

module.exports = { FractalPreset, decode7Bit, encode7Bit };
