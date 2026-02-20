const fs = require('fs');
const path = require('path');
const { FractalPreset } = require('./fractal_preset');

function toHex(buffer) {
  return buffer.toString('hex');
}

function verify() {
  const filePath = path.join(__dirname, 'preset.syx');
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }

  // Read Original
  const originalBuffer = fs.readFileSync(filePath);
  console.log(`Original Size: ${originalBuffer.length}`);

  // Parse
  let preset;
  try {
    preset = FractalPreset.fromBuffer(originalBuffer);
    console.log(`Parsed ${preset.messages.length} messages.`);
  } catch (e) {
    console.error(`Failed to parse: ${e.message}`);
    process.exit(1);
  }

  // Reconstruct
  const reconstructedBuffer = preset.toBuffer();
  console.log(`Reconstructed Size: ${reconstructedBuffer.length}`);

  // Compare bit-perfect
  if (originalBuffer.equals(reconstructedBuffer)) {
    console.log("SUCCESS: Reconstructed buffer is identical to original.");
  } else {
    console.error("FAIL: Buffers differ.");
    // Find first difference
    for (let i = 0; i < originalBuffer.length; i++) {
      if (originalBuffer[i] !== reconstructedBuffer[i]) {
        console.error(`Difference at offset ${i}: Orig ${originalBuffer[i].toString(16)} vs New ${reconstructedBuffer[i].toString(16)}`);
        break;
      }
    }
  }
}

verify();
