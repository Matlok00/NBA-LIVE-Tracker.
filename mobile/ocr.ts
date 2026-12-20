import { recognizeText } from "expo-ocr-kit";

export async function recognizeScreenshot(uri: string): Promise<{ text: string }> {
  const result = await recognizeText(uri);
  return { text: result.text || "" };
}
