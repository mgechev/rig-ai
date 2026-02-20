const fs = require('fs');
const path = require('path');

// Fractal Audio Manufacturer ID
const FRACTAL_MANUFACTURER_ID = [0x00, 0x01, 0x74];

function toHex(num, padding = 2) {
  if (typeof num !== 'number') return '??';
  return num.toString(16).padStart(padding, '0').toUpperCase();
}

function parseSysEx(buffer) {
  let offset = 0;
  const messages = [];

  while (offset < buffer.length) {
    if (buffer[offset] !== 0xF0) {
      offset++;
      continue;
    }

    const start = offset;
    let end = -1;

    for (let i = start + 1; i < buffer.length; i++) {
      if (buffer[i] === 0xF7) {
        end = i;
        break;
      }
    }

    if (end === -1) {
      console.error(`[ERROR] Incomplete SysEx message starting at ${start}`);
      break;
    }

    const message = buffer.subarray(start, end + 1);
    messages.push(message);
    offset = end + 1;
  }

  return messages;
}

function decodeFractal7Bit(data) {
  const decoded = [];
  let i = 0;
  while (i < data.length) {
    if (i + 1 >= data.length) break; // Need at least 1 byte for MSB, but usually 8 bytes total for 7 decoded
    const msbByte = data[i];
    i++;

    // The following 7 bytes (or fewer if end of stream) are data bytes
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

function calculateChecksum(data) {
  // XOR from end of F0 (Start of Manuf ID) to end of Data
  let xor = 0;
  for (const b of data) {
    xor ^= b;
  }
  return xor;
}

function analyzeMessage(msg, index) {
  if (msg.length < 6) {
    console.log(`Msg ${index}: Too short (${msg.length} bytes)`);
    return;
  }

  const manuf = [msg[1], msg[2], msg[3]];
  if (manuf[0] !== FRACTAL_MANUFACTURER_ID[0] || manuf[1] !== FRACTAL_MANUFACTURER_ID[1] || manuf[2] !== FRACTAL_MANUFACTURER_ID[2]) {
    console.log(`Msg ${index}: Unknown Manufacturer ${manuf.map(b => toHex(b)).join(' ')}`);
    return;
  }

  const modelId = msg[4];
  const opcode = msg[5];
  const checksumByte = msg[msg.length - 2];

  // Checksum verification
  // Region: From Manuf ID (msg[1]) up to Data End (msg[length-3]) ??
  // Standard MIDI SysEx Checksum often excludes F0 and F7.
  // Fractal: "The checksum is the XOR of all bytes from the first byte of the manufacturer ID to the last byte of data."
  const dataForChecksum = msg.subarray(0, msg.length - 2); // F0 ... Data
  let calcChecksum = 0;
  // Try: XOR of everything excluding F0
  for (let i = 0; i < dataForChecksum.length - 1; i++) { // 0 to length-2
    // wait, dataForChecksum includes F0 at index 0
    if (i === 0) continue; // Skip F0
    calcChecksum ^= dataForChecksum[i];
  }

  // Some formats include the checksum itself in the XOR sum which should equal 0?
  // Let's print both.

  const dataPayload = msg.subarray(6, msg.length - 2);

  console.log(`Msg ${index}:`);
  console.log(`  Length: ${msg.length}`);
  console.log(`  Model ID: ${toHex(modelId)}`);
  console.log(`  Opcode: ${toHex(opcode)}`);
  console.log(`  Checksum: ${toHex(checksumByte)} (Calc (xor F0..Data): ${toHex(calcChecksum)})`);

  let type = `Unknown (${toHex(opcode)})`;
  switch (opcode) {
    case 0x01: type = "Preset Header?"; break;
    case 0x77: type = "Preset Header (Opcode 77)"; break;
    case 0x78: type = "Preset Data (Opcode 78)"; break;
    case 0x79: type = "Preset End (Opcode 79)"; break;
  }
  console.log(`  Type: ${type}`);

  if (opcode === 0x78) {
    // First 2 bytes of payload might be block ID?
    const blockId = (dataPayload[0] << 7) | dataPayload[1]; // Just guessing
    // Or uncompressed?
    // Let's try decoding everything.
    const decoded = decodeFractal7Bit(dataPayload);

    console.log(`  Decoded Length: ${decoded.length}`);

    // Print recognizable strings
    let ascii = '';
    for (const b of decoded) {
      if (b >= 32 && b <= 126) ascii += String.fromCharCode(b);
      else ascii += '.';
    }
    console.log(`  Decoded ASCII (Sample): ${ascii.substring(0, 100)}...`);
  }
}

function main() {
  const filePath = path.join(__dirname, 'preset.syx');
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }

  const buffer = fs.readFileSync(filePath);
  console.log(`Read ${buffer.length} bytes from ${filePath}`);

  const messages = parseSysEx(buffer);
  console.log(`Found ${messages.length} SysEx messages.`);

  messages.forEach((msg, i) => analyzeMessage(msg, i));
}

main();
