const fs = require('fs');
const path = require('path');
const { FractalPreset, decode7Bit, encode7Bit } = require('./fractal_preset');

// We use the `parameter_map.json` to know which index is which for our basic settings.
// For Amp 1 (ID 106), we mapped:
// 0: "Amp Type / Model",
// 1: "Input Drive",
// 2: "Bass",
// 3: "Mid",
// 4: "Treble",
// 5: "Presence",
// 6: "Master Volume"

// Value normalization: Fractal usually uses 0-65535 or 0-1000 for 0-10.00 values.
// In our report, we saw (val/100) -> so 5.00 on screen is roughly 500 internally? 
// Actually, 0-10 ranges on Fractal are often 0-65535 mapped to 0-10.
// Let's assume standard float mapped to 0-65535 for now (except Model Index which is an absolute integer).
// Ex: raw 33588 -> (33588/65535)*10 = ~5.12 

function mapTo16Bit(value0to10) {
  // Clamp to 0-10
  const clamped = Math.max(0, Math.min(10, value0to10));
  // Scale to 0-65535
  const scaled = Math.round((clamped / 10.0) * 65535);
  return scaled;
}

function updateBlockParams(combinedPayload, blockId, paramsObj, paramMapConfig) {
  // Find the block in the payload
  let blockOffset = -1;
  for (let i = 0; i < combinedPayload.length - 1; i++) {
    if (combinedPayload[i + 1] === 0x00 && combinedPayload[i] === blockId) {
      blockOffset = i;
      break;
    }
  }

  if (blockOffset === -1) {
    console.warn(`Warning: Block ID ${blockId} not found in template. Cannot apply settings.`);
    return;
  }

  console.log(`Found Block ID ${blockId} at offset ${blockOffset}. Injecting parameters...`);

  let dataOffset = blockOffset + 2; // skip ID

  // Create a reverse lookup from Name -> Index based on our config
  const nameToIndex = {};
  for (const [idx, name] of Object.entries(paramMapConfig.parameters)) {
    nameToIndex[name] = parseInt(idx, 10);
  }

  for (const [paramName, paramValue] of Object.entries(paramsObj)) {
    // Map json key to mapped name
    let jsonMappedName = "";
    if (paramName === "modelIndex" || paramName === "cabIndex") jsonMappedName = (blockId === 106) ? "Amp Type / Model" : "Cab Type / Model";
    if (paramName === "inputDrive") jsonMappedName = "Input Drive";
    if (paramName === "bass") jsonMappedName = "Bass";
    if (paramName === "mid") jsonMappedName = "Mid";
    if (paramName === "treble") jsonMappedName = "Treble";
    if (paramName === "presence") jsonMappedName = "Presence";
    if (paramName === "masterVolume") jsonMappedName = "Master Volume";

    if (nameToIndex[jsonMappedName] !== undefined) {
      const pIdx = nameToIndex[jsonMappedName];
      const targetOffset = dataOffset + (pIdx * 2);

      let rawValue = 0;
      if (paramName.endsWith('Index')) {
        // Absolute integer (e.g. Model ID)
        rawValue = paramValue;
      } else {
        // 0-10 scaled to 16-bit
        rawValue = mapTo16Bit(paramValue);
      }

      // Write 16-bit LE
      combinedPayload.writeUInt16LE(rawValue, targetOffset);
      console.log(`  Set [${jsonMappedName}] (Index ${pIdx}) to ${paramValue} -> Raw: ${rawValue}`);
    }
  }
}


function main() {
  const jsonPath = process.argv[2];
  const templatePath = process.argv[3] || 'preset.syx';
  const outputPath = process.argv[4] || 'generated_preset.syx';

  if (!jsonPath) {
    console.error("Usage: node json_to_syx.js <generated_params.json> [template.syx] [output.syx]");
    process.exit(1);
  }

  console.log(`Loading AI params from ${jsonPath}...`);
  const aiParams = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  const paramMapConfig = JSON.parse(fs.readFileSync('parameter_map.json', 'utf8'));

  console.log(`Loading template preset ${templatePath}...`);
  const buffer = fs.readFileSync(templatePath);
  const preset = FractalPreset.fromBuffer(buffer);

  // 1. We need to work on the decoded payload, modify it, then encode it back.
  // However, the original file might be split into multiple 0x78 messages.
  // If we just combine all 0x78 payloads, modify them, and repack them, the boundaries won't match the original perfectly
  // unless the chunk size is standard. Axe-Fx II uses 128 bytes decoded usually.

  // Safer approach: decode each 0x78 payload into one giant buffer, modify it, then repack it precisely the way `fractal_preset.js` `toBuffer()` does it!
  // Wait, `fractal_preset.js` `toBuffer()` takes `preset.messages` which has the packed `payload`.
  // We must update `preset.messages` payload.

  let combinedPayload = Buffer.alloc(0);
  // Keep track of sizes so we can split it back perfectly
  const messagePayloadSizes = [];

  for (const msg of preset.messages) {
    if (msg.opcode === 0x78) {
      const decoded = decode7Bit(msg.payload);
      combinedPayload = Buffer.concat([combinedPayload, decoded]);
      messagePayloadSizes.push(decoded.length);
    }
  }

  // 2. Modify the combined payload
  if (aiParams.amp1) {
    updateBlockParams(combinedPayload, 106, aiParams.amp1, paramMapConfig["106"]);
  }
  if (aiParams.cab1) {
    updateBlockParams(combinedPayload, 108, aiParams.cab1, paramMapConfig["108"]);
  }

  // Attempt to inject Preset Name (Assumed to be in header block or start of payload?)
  // In our `analyze_structure.js`, we found strings at varied offsets.
  // Offset 96: "\eE&"
  // Offset 6104: "K9Rj"
  // preset names are notoriously hard to find without clear offsets. We will leave name replacement out for now to ensure stable presets.

  // 3. Re-split the combined payload and pack it back into the messages
  console.log("Re-packing modified data...");
  let currentOffset = 0;
  let msgIndex = 0;

  for (let i = 0; i < preset.messages.length; i++) {
    const msg = preset.messages[i];
    if (msg.opcode === 0x78) {
      const chunkSize = messagePayloadSizes[msgIndex];
      const decodedChunk = combinedPayload.subarray(currentOffset, currentOffset + chunkSize);

      // pack 7bit
      const packed = encode7Bit(decodedChunk);
      msg.payload = packed;

      currentOffset += chunkSize;
      msgIndex++;
    }
  }

  // 4. Generate the final Syx Buffer via the module
  const outBuffer = preset.toBuffer();
  fs.writeFileSync(outputPath, outBuffer);

  console.log(`\nSuccessfully created ${outputPath}!`);
  console.log(`You can now import this file into your Fractal device.`);
}

main();
