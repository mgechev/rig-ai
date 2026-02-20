const fs = require('fs');
const { FractalPreset, decode7Bit } = require('./fractal_preset');

function main() {
  const inputPath = process.argv[2] || 'preset.syx';
  const buffer = fs.readFileSync(inputPath);
  const preset = FractalPreset.fromBuffer(buffer);

  console.log(`Analyzing ${inputPath}...`);

  let combinedPayload = Buffer.alloc(0);

  // Combine all 0x78 payloads in order
  for (const msg of preset.messages) {
    if (msg.opcode === 0x78) {
      const decoded = decode7Bit(msg.payload);
      combinedPayload = Buffer.concat([combinedPayload, decoded]);
    }
  }

  console.log(`Total Decoded Payload Size: ${combinedPayload.length} bytes`);

  // 1. Scan for printable strings
  console.log("\n--- Strings Found ---");
  let currentString = "";
  for (let i = 0; i < combinedPayload.length; i++) {
    const byte = combinedPayload[i];
    if (byte >= 32 && byte <= 126) {
      currentString += String.fromCharCode(byte);
    } else {
      if (currentString.length >= 4) { // Min length 4
        console.log(`Offset ${i - currentString.length}: "${currentString}"`);
      }
      currentString = "";
    }
  }

  // 2. Histogram of values (to see if 16-bit or 8-bit dominates)
  // ... useful to see if it's sparse or dense

  // 3. Look for "Block-like" headers
  // Hypothethis: Blocks might start with a specific sequence or ID.
  // If we assume ID is 2 bytes (or 1 byte), let's look for common IDs.
  // Amp 1 ID? 106? (0x6A)
  // Let's scan for 0x6A followed by low numbers.

  console.log("\n--- Potential Amp 1 (ID 106 / 0x6A) Occurrences ---");
  for (let i = 0; i < combinedPayload.length - 10; i++) {
    // Check for 0x6A as a byte (aligned?)
    if (combinedPayload[i] === 0x6A) {
      // Just print a small window around it
      const window = combinedPayload.subarray(i, i + 16).toString('hex');
      console.log(`Offset ${i}: 6A ... -> ${window}`);
    }
  }

  // Dump first 256 bytes for visual check
  console.log("\n--- First 256 bytes ---");
  console.log(combinedPayload.subarray(0, 256).toString('hex'));
}

main();
