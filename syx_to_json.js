const fs = require('fs');
const path = require('path');
const { FractalPreset, decode7Bit } = require('./fractal_preset');

function toHex(buffer) {
  return buffer.toString('hex');
}

function toAscii(buffer) {
  let ascii = '';
  for (const b of buffer) {
    if (b >= 32 && b <= 126) ascii += String.fromCharCode(b);
    else ascii += '.';
  }
  return ascii;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.error("Usage: node syx_to_json.js <path_to_syx_file> [output_json_file]");
    process.exit(1);
  }

  const inputPath = args[0];
  const outputPath = args[1] || inputPath.replace(/\.syx$/i, '.json');

  if (!fs.existsSync(inputPath)) {
    console.error(`File not found: ${inputPath}`);
    process.exit(1);
  }

  try {
    const buffer = fs.readFileSync(inputPath);
    const preset = FractalPreset.fromBuffer(buffer);

    const jsonOutput = {
      metadata: {
        filename: path.basename(inputPath),
        size: buffer.length,
        messageCount: preset.messages.length
      },
      messages: preset.messages.map((msg, index) => {
        const isData = msg.opcode === 0x78;
        let data = null;
        let decodedHex = null;
        let decodedAscii = null;
        let status = "Valid";

        if (isData) {
          const decoded = decode7Bit(msg.payload);
          decodedHex = toHex(decoded);
          decodedAscii = toAscii(decoded);

          let allZeros = true;
          for (let i = 0; i < decoded.length; i++) {
            if (decoded[i] !== 0) {
              allZeros = false;
              break;
            }
          }
          if (allZeros) status = "Empty (All Zeros)";

          data = {
            // Attempt to break down if we knew the format, for now just bulk hex
            size: decoded.length
          };
        }

        return {
          index,
          opcode: `0x${msg.opcode.toString(16).toUpperCase()}`,
          type: getOpcodeDescription(msg.opcode),
          status: isData ? status : "Control Message",
          modelId: `0x${msg.modelId.toString(16).toUpperCase()}`,
          payloadSize: msg.payload.length,
          payloadHex: toHex(msg.payload), // Raw 7-bit packed
          decodedData: isData ? {
            size: data.size,
            hex: decodedHex,
            ascii: decodedAscii
          } : undefined
        };
      })
    };

    fs.writeFileSync(outputPath, JSON.stringify(jsonOutput, null, 2));
    console.log(`Successfully converted ${inputPath} to ${outputPath}`);

  } catch (error) {
    console.error("Error processing file:", error.message);
    process.exit(1);
  }
}

function getOpcodeDescription(opcode) {
  switch (opcode) {
    case 0x01: return "Preset Header?";
    case 0x77: return "Preset Header";
    case 0x78: return "Preset Data";
    case 0x79: return "Preset End";
    default: return "Unknown";
  }
}

main();
