import { GoogleGenAI } from '@google/genai';
import { resolveAiProviderConfig } from '../config/env.js';

export const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_VISION_MODEL = process.env.GEMINI_VISION_MODEL || DEFAULT_GEMINI_MODEL;
export const DEFAULT_GEMINI_EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';

let cachedClient = null;
let cachedKey = null;

export function getGeminiApiKey() {
  return resolveAiProviderConfig(process.env).geminiApiKey;
}

export function isGeminiConfigured() {
  return resolveAiProviderConfig(process.env).geminiConfigured;
}

export function getGeminiClient() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (cachedClient && cachedKey === apiKey) return cachedClient;
  cachedKey = apiKey;
  cachedClient = new GoogleGenAI({ apiKey });
  return cachedClient;
}

/**
 * Helper to extract text from a Gemini Interactions API response.
 */
export function extractInteractionText(interaction) {
  if (!interaction) return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
  const textParts = [];
  for (const out of outputs) {
    if (out?.type === 'text' && typeof out.text === 'string') {
      textParts.push(out.text);
    } else if (Array.isArray(out?.content)) {
      for (const part of out.content) {
        if (part?.type === 'text' && typeof part.text === 'string') {
          textParts.push(part.text);
        }
      }
    }
  }
  return textParts.join('\n').trim();
}

/**
 * Helper to extract function calls from a Gemini Interactions API response.
 */
export function extractInteractionToolCalls(interaction) {
  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  const calls = [];
  for (const out of outputs) {
    if (out?.type === 'function_call' && out.name) {
      calls.push({
        id: out.id || out.call_id || `call_${calls.length + 1}`,
        name: out.name,
        arguments: out.arguments || out.args || {}
      });
    }
  }
  return calls;
}

/**
 * Call Gemini Interactions API with optional multimodal input, JSON schema, and function tools.
 */
export async function callGeminiInteraction({
  model = DEFAULT_GEMINI_MODEL,
  input,
  systemInstruction,
  tools,
  responseFormat,
  previousInteractionId,
  temperature = 0.25
}) {
  const client = getGeminiClient();
  if (!client) return null;

  const payload = {
    model,
    input,
    ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
    ...(tools?.length ? { tools } : {}),
    ...(responseFormat ? { response_format: responseFormat } : {}),
    ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
    generation_config: { temperature }
  };

  const { geminiTimeoutMs } = resolveAiProviderConfig(process.env);
  let timer = null;
  try {
    return await Promise.race([
      client.interactions.create(payload),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Gemini API request timed out');
          err.name = 'TimeoutError';
          reject(err);
        }, geminiTimeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Generate an embedding vector using Gemini embedding model.
 */
export async function generateGeminiEmbedding(text) {
  const client = getGeminiClient();
  if (!client || !text) return null;
  try {
    const res = await client.models.embedContent({
      model: DEFAULT_GEMINI_EMBEDDING_MODEL,
      contents: String(text).slice(0, 6000)
    });
    const values = res?.embeddings?.[0]?.values || res?.embedding?.values;
    return Array.isArray(values) && values.length ? values : null;
  } catch {
    return null;
  }
}
