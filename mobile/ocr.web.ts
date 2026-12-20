import { createWorker } from "tesseract.js";

export async function recognizeScreenshot(uri: string): Promise<{ text: string }> {
  const worker = await createWorker("eng");
  try {
    const result = await worker.recognize(uri);
    return { text: result.data.text || "" };
  } finally {
    await worker.terminate();
  }
}
