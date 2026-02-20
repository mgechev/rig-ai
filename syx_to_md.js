const fs = require('fs');
const path = require('path');
const { FractalPreset, decode7Bit } = require('./fractal_preset');

// Load dynamic parameter map
const paramMapPath = path.join(__dirname, 'parameter_map.json');
let PARAM_MAP = {};
if (fs.existsSync(paramMapPath)) {
  PARAM_MAP = JSON.parse(fs.readFileSync(paramMapPath, 'utf8'));
}

const BLOCK_IDS = {
  106: "Amp 1",
  107: "Amp 2",
  108: "Cab 1",
  109: "Cab 2",
  116: "Reverb 1",
  100: "Compressor 1",
  10: "Wah 1"
};

function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("Usage: node syx_to_md.js <input.syx> [output.md]");
    process.exit(1);
  }
  const outputPath = process.argv[3] || inputPath.replace(/\.syx$/i, '_report.md');

  console.log(`Processing ${inputPath} to ${outputPath}...`);

  const buffer = fs.readFileSync(inputPath);
  const preset = FractalPreset.fromBuffer(buffer);

  let markdown = `# Fractal Preset Report: ${path.basename(inputPath)}\n\n`;
  markdown += `**Model ID:** 0x${preset.messages[0].modelId.toString(16).toUpperCase()} (Likely FM3)\n\n`;

  let combinedPayload = Buffer.alloc(0);
  // Gather all 0x78 payload data into one stream
  for (const msg of preset.messages) {
    if (msg.opcode === 0x78) {
      combinedPayload = Buffer.concat([combinedPayload, decode7Bit(msg.payload)]);
    }
  }

  markdown += `## Identified Blocks\n\n`;
  markdown += `This report lists extracted blocks with human-readable setting names where mapped.\n`;
  markdown += `> **Note:** Exact parameter mapping for Fractal devices is proprietary and can vary by firmware. The names provided here are structural templates based on generic amplifier settings. You may need to cross-reference the raw values with an official editor like FM3-Edit or FracTool to precisely map all settings.\n\n`;

  const foundBlocks = [];

  // Scan for blocks
  for (let i = 0; i < combinedPayload.length - 1; i++) {
    // Little Endian ID Check
    if (combinedPayload[i + 1] === 0x00) {
      const id = combinedPayload[i];
      if (BLOCK_IDS[id]) {
        const name = BLOCK_IDS[id];
        // Check if we already found this block nearby
        if (foundBlocks.length > 0 && foundBlocks[foundBlocks.length - 1].offset > i - 20 && foundBlocks[foundBlocks.length - 1].id === id) {
          continue;
        }

        foundBlocks.push({ id, name, offset: i });
      }
    }
  }

  if (foundBlocks.length === 0) {
    markdown += `No standard blocks identified.\n`;
  } else {
    for (const block of foundBlocks) {
      const blockConfig = PARAM_MAP[block.id.toString()] || { name: block.name, parameters: {} };
      const displayName = blockConfig.name || block.name;

      markdown += `### ${displayName} \n`;
      markdown += `**Block ID:** ${block.id} | **Data Offset:** ${block.offset}\n\n`;
      markdown += `| Setting Name (Index) | Raw Value (16-bit) | Hex | Estimate (Val/100) |\n`;
      markdown += `|---|---|---|---|\n`;

      // Extract next ~128 bytes (64 params)
      let dataOffset = block.offset + 2;
      let paramCount = 64;

      for (let p = 0; p < paramCount; p++) {
        if (dataOffset + 1 >= combinedPayload.length) break;

        const val = combinedPayload.readUInt16LE(dataOffset);
        const paramName = blockConfig.parameters[p.toString()] || `Unknown Parameter ${p}`;

        // Show if it's named or non-zero
        if (val !== 0 || blockConfig.parameters[p.toString()]) {
          markdown += `| **${paramName}** (${p}) | ${val} | 0x${val.toString(16).toUpperCase().padStart(4, '0')} | ${(val / 100).toFixed(2)} |\n`;
        }

        dataOffset += 2;
      }
      markdown += `\n`;
    }
  }

  fs.writeFileSync(outputPath, markdown);
  console.log(`Report generated at ${outputPath}`);
}

main();
