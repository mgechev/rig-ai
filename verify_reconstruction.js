const fs = require('fs');
const path = require('path');

const FRACTAL_MANUFACTURER_ID = [0x00, 0x01, 0x74];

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

function calculateChecksum(data) {
  // data should be F0 ... Data (excluding Checksum and F7) 
  // Wait, let's pass everything from F0 to Data End
  let xor = 0;
  for (const b of data) {
    xor ^= b;
  }
  // Algorithm: (XOR without Checksum) ^ 0x70  
  // Or (XOR_Including_F0) & 0x7F ?
  // Let's assume (XOR_Excluding_F0_Including_Manuf) ^ 0x70 based on finding.

  // Actually, let's test the "Excluding F0" hypothesis.
  // My previous manual calc excluded F0.
  // Msg 0 (matches): XOR_NoF0 = 0x2C. File = 0x5C. 0x2C ^ 0x70 = 0x5C.

  return xor; // This is XOR_Including_F0 if we pass that.
}

function verify(filePath) {
  const buffer = fs.readFileSync(filePath);
  const messages = parseSysEx(buffer);

  messages.forEach((msg, i) => {
    const fileChecksum = msg[msg.length - 2];
    const dataForChecksum = msg.subarray(0, msg.length - 2); // F0 ... Data

    let xorSum = 0;
    // Exclude F0? 
    for (let j = 0; j < dataForChecksum.length; j++) {
      if (j === 0) continue; // Skip F0
      xorSum ^= dataForChecksum[j];
    }

    const predicted = (xorSum ^ 0x70) & 0x7F; // & 0x7F safely

    let status = 'OK';
    if (predicted !== fileChecksum) {
      status = `FAIL (Expected ${predicted.toString(16).toUpperCase()}, Got ${fileChecksum.toString(16).toUpperCase()}, Diff ${Math.abs(predicted - fileChecksum)})`;
    }

    console.log(`Msg ${i}: ${status}`);
  });
}

const filePath = path.join(__dirname, 'preset.syx');
verify(filePath);
