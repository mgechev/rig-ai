const { GoogleGenAI, Type, Schema } = require('@google/genai');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

let ai = null;
if (process.env.GEMINI_API_KEY) {
  ai = new GoogleGenAI({});
}

const paramSchema = {
  type: Type.OBJECT,
  properties: {
    presetName: {
      type: Type.STRING,
      description: "A short, unique name for the preset (max 16 chars).",
    },
    amp1: {
      type: Type.OBJECT,
      properties: {
        modelIndex: {
          type: Type.NUMBER,
          description: "The integer index of the Amp Model (0-200). e.g., 50 for a generic Marshall, 10 for Fender.",
        },
        inputDrive: {
          type: Type.NUMBER,
          description: "Input Drive (0.00 to 10.00)",
        },
        bass: {
          type: Type.NUMBER,
          description: "Bass (0.00 to 10.00)",
        },
        mid: {
          type: Type.NUMBER,
          description: "Mid (0.00 to 10.00)",
        },
        treble: {
          type: Type.NUMBER,
          description: "Treble (0.00 to 10.00)",
        },
        presence: {
          type: Type.NUMBER,
          description: "Presence (0.00 to 10.00)",
        },
        masterVolume: {
          type: Type.NUMBER,
          description: "Master Volume (0.00 to 10.00)",
        }
      },
      required: ["modelIndex", "inputDrive", "bass", "mid", "treble", "presence", "masterVolume"]
    },
    cab1: {
      type: Type.OBJECT,
      properties: {
        cabIndex: {
          type: Type.NUMBER,
          description: "The integer index of the Cab Model (0-1000).",
        }
      },
      required: ["cabIndex"]
    }
  },
  required: ["presetName", "amp1", "cab1"]
};

async function main() {
  const prompt = process.argv[2];
  if (!prompt) {
    console.error("Usage: node prompt_to_json.js \"Song Name or Tone Description\"");
    console.error("Example: node prompt_to_json.js \"Enter Sandman clean intro\"");
    process.exit(1);
  }

  const outputPath = process.argv[3] || 'generated_params.json';

  console.log(`Analyzing tone request: "${prompt}"...`);

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `You are an expert guitar tone crafter using a Fractal Audio device (like FM3 or Axe-Fx III).
            
            The user wants a preset for the following song or style: "${prompt}"
            
            Generate the exact settings needed for the Amp 1 and Cab 1 blocks to achieve this tone. 
            Output the result in the requested JSON format. Use standard value ranges (0.00 to 10.00). Ensure the amp model index is a reasonable guess for the style (e.g., 50 for Marshall, 10 for Fender, 100 for Mesa).`,
      config: {
        temperature: 0.2, // Low temp for more deterministic tech settings
        responseMimeType: 'application/json',
        responseSchema: paramSchema,
      }
    });

    const jsonStr = response.text;

    // Minor validation
    const parsed = JSON.parse(jsonStr);

    fs.writeFileSync(outputPath, JSON.stringify(parsed, null, 2));
    console.log(`\nSuccessfully generated params to ${outputPath}`);
    console.log(JSON.stringify(parsed, null, 2));

  } catch (err) {
    console.error("Error generating preset parameters:", err);
  }
}

main();
