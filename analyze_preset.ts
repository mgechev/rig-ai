import * as fs from 'fs';
import * as path from 'path';

// Fractal Audio Manufacturer ID
const FRACTAL_MANUFACTURER_ID = [0x00, 0x01, 0x74];

function toHex(num: number, padding = 2): string {
  return num.toString(16).padStart(padding, '0').toUpperCase();
}

function parseSysEx(buffer: Buffer) {
  let offset = 0;
  const messages = [];

  while (offset < buffer.length) {
    // Find start of SysEx
    if (buffer[offset] !== 0xF0) {
      // Scan for F0 if not at start (shouldn't happen in well-formed file but good for robustness)
      console.warn(`[WARN] Unexpected byte ${toHex(buffer[offset])} at offset ${offset}. Scanning for F0...`);
      offset++;
      continue;
    }

    const start = offset;
    let end = -1;

    // Find end of SysEx (F7)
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

    // Extract message
    const message = buffer.subarray(start, end + 1);
    messages.push(message);
    offset = end + 1;
  }

  return messages;
}

function decode7Bit(data: Uint8Array): Uint8Array {
  // Fractal uses a specific packing for some data, likely 7-bit to 8-bit unpacking.
  // Usually it's converting 8 bytes of 7-bit data to 7 bytes of 8-bit data, or similar.
  // "Pro" audio gear often dumps raw memory structures packed into 7-bit MIDI bytes.
  // Common packing: High bits of 7 bytes are stored in the 8th byte.
  // Or just simple 2-nybble encoding.

  // Let's first just dump the raw data to see if we can recognize patterns (like text).
  return data;
}


// Unpack 7-bit data to 8-bit. 
// This unpacks a sequence of 8 bytes (where the first byte contains the high bits for the next 7 bytes)
// into 7 bytes of 8-bit data.
// Based on common MIDI SysEx packing (e.g. Behringer, etc., often used).
// Fractal might use:
// 1 byte (bits 0-6 of data)
// ...
// Actually, looking at the hexdump:
// 00000010: ... 5554 0236 ...
// "UT" is 55 54.
// If it's pure ASCII, it's already 8-bit but < 128.
// The file has logic.

function analyzeMessage(msg: Buffer, index: number) {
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
  const data = msg.subarray(6, msg.length - 2); // Exclude header (6 bytes) and checksum/end (2 bytes, usually checksum is before F7)
  // Actually checksum is usually the last byte before F7.

  console.log(`Msg ${index}:`);
  console.log(`  Length: ${msg.length}`);
  console.log(`  Model ID: ${toHex(modelId)}`);
  console.log(`  Opcode: ${toHex(opcode)}`);

  // Attempt to interpret opcode
  switch (opcode) {
    case 0x01: console.log("  Type: Preset Header?"); break;
    case 0x77: console.log("  Type: Preset Header (Opcode 77)"); break;
    case 0x78: console.log("  Type: Preset Data (Opcode 78)"); break;
    case 0x79: console.log("  Type: Preset End (Opcode 79)"); break;
    default: console.log(`  Type: Unknown (${toHex(opcode)})`);
  }

  // Dump first few bytes of data
  console.log(`  Data (first 16 bytes): ${data.subarray(0, 16).toString('hex')}`);

  // Try to find readable strings in data
  let ascii = '';
  for (const b of data) {
    if (b >= 32 && b <= 126) ascii += String.fromCharCode(b);
    else ascii += '.';
  }
  // Limit ascii length for display
  if (ascii.length > 64) ascii = ascii.substring(0, 64) + '...';
  console.log(`  ASCII: ${ascii}`);
}

async function main() {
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
