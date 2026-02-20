const fs = require('fs');
const { FractalPreset, decode7Bit } = require('./fractal_preset');

function main() {
  const inputPath = process.argv[2] || 'preset.syx';
  const buffer = fs.readFileSync(inputPath);
  const preset = FractalPreset.fromBuffer(buffer);

  console.log(`Scanning ${inputPath} for Block IDs...`);

  let combinedPayload = Buffer.alloc(0);
  for (const msg of preset.messages) {
    if (msg.opcode === 0x78) {
      combinedPayload = Buffer.concat([combinedPayload, decode7Bit(msg.payload)]);
    }
  }

  const startOffset = 0; // Skip global header if needed, but scanning everything is safer

  // Candidates based on Axe-Fx II / Wiki
  const candidates = [
    { id: 106, hex: '6a00', name: 'Amp 1' },
    { id: 107, hex: '6b00', name: 'Amp 2' },
    { id: 108, hex: '6c00', name: 'Cab 1' },
    { id: 109, hex: '6d00', name: 'Cab 2' },
    { id: 116, hex: '7400', name: 'Reverb 1' },
    { id: 100, hex: '6400', name: 'Compressor 1' }
  ];

  console.log("\n--- Little Endian Search (ID 00) ---");
  for (const cand of candidates) {
    let found = 0;
    for (let i = startOffset; i < combinedPayload.length - 1; i++) {
      if (combinedPayload[i] === (cand.id & 0xFF) && combinedPayload[i + 1] === 0x00) {
        // Heuristic: Check if surrounding bytes look like a header
        // e.g. [ID] [00] [Ver] [00] [Len] ...
        // Just dump context
        const context = combinedPayload.subarray(i, i + 16).toString('hex');
        console.log(`[${cand.name}] Found at Offset ${i}: ${context}`);
        found++;
      }
    }
    if (found === 0) console.log(`[${cand.name}] Not found.`);
  }

  console.log("\n--- Big Endian Search (00 ID) ---");
  for (const cand of candidates) {
    let found = 0;
    for (let i = startOffset; i < combinedPayload.length - 1; i++) {
      if (combinedPayload[i] === 0x00 && combinedPayload[i + 1] === (cand.id & 0xFF)) {
        const context = combinedPayload.subarray(i, i + 16).toString('hex');
        console.log(`[${cand.name}] Found at Offset ${i}: ${context}`);
        found++;
      }
    }
    if (found === 0) console.log(`[${cand.name}] Not found.`);
  }
}

main();
