import { createGeminiOcrExtractHandler } from './handler.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const handler = createGeminiOcrExtractHandler({
  env: Deno.env,
  generateJsonText: async ({ apiKey, prompt, mimeType, imageBase64 }) => {
    const pkg = 'npm:@google/genai';
    const { GoogleGenAI } = await import(pkg);
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    });
    return response.text || '{"items":[]}';
  },
});

Deno.serve(handler);
