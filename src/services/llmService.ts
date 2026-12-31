import { z } from "zod";
import { DEFAULT_CLEANUP_PROMPT, GROQ_API_URL, MIN_WORDS_FOR_CLEANUP } from "../lib/constants";
import { httpFetch } from "../lib/http";
import type { ToneMode } from "../types/tone";

const LLMResponseSchema = z.object({
  choices: z.array(
    z.object({
      message: z.object({
        content: z.string(),
      }),
    })
  ),
});

export async function cleanText(
  rawText: string,
  toneMode: ToneMode,
  language: string,
  apiKey: string,
  model: string,
  baseUrl?: string,
  systemPromptOverride?: string
): Promise<string> {
  const wordCount = rawText
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
  if (wordCount < MIN_WORDS_FOR_CLEANUP) {
    return rawText;
  }

  const template = systemPromptOverride ?? DEFAULT_CLEANUP_PROMPT;
  const systemPrompt = template.replace("{toneMode}", toneMode).replace("{language}", language);

  let response: Response;
  try {
    response = await httpFetch(`${baseUrl ?? GROQ_API_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: rawText },
        ],
        temperature: 0.3,
      }),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Network error reaching LLM API: ${msg}`);
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => "Unknown error");
    throw new Error(`LLM API error ${response.status}: ${errorText}`);
  }

  const data: unknown = await response.json();
  const parsed = LLMResponseSchema.safeParse(data);

  if (!parsed.success) {
    throw new Error("Unexpected response format from LLM API");
  }

  const content = parsed.data.choices[0]?.message.content;
  if (!content) {
    throw new Error("LLM API returned empty content");
  }

  return content.trim();
}
