import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface OptimizationOptions {
  tone: string;
  framework: string;
}

export async function optimizePrompt(rawInput: string, options: OptimizationOptions): Promise<string> {
  const model = "gemini-3-flash-preview";

  const systemInstruction = `
You are a Prompt Optimization Engine. Your task is to take the user's 'Raw Input' and rewrite it into a professional, structured prompt for any LLM like ChatGPT, Claude, and Google Gemini.

Follow the ${options.framework} framework logic.
Tone: ${options.tone}

The output must be structured as follows:
Role: Assign a world-class expert persona relevant to the task.
Context: Briefly explain the background or goal.
Task: Use clear, action-oriented verbs.
Constraints: List what to avoid and what to prioritize.
Format: Specify exactly how the response should look (Markdown, Tables, Code Blocks, etc.).

Raw Input: {{ ${rawInput} }}.

Optimize this now.
  `.trim();

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: systemInstruction }] }],
    });

    return response.text || "Failed to optimize prompt. Please try again.";
  } catch (error) {
    console.error("Gemini Error:", error);
    throw error;
  }
}

export async function suggestImprovements(rawInput: string): Promise<string[]> {
  const model = "gemini-3-flash-preview";

  const prompt = `
    Analyze the following prompt draft and provide exactly 3 concise, actionable suggestions to improve it based on prompt engineering best practices (e.g., adding constraints, specifying format, clarifying persona, adding context).
    
    Format the output as a simple bulleted list with just the suggestions.
    
    Prompt Draft: "${rawInput}"
    
    Suggestions:
  `.trim();

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text: prompt }] }],
    });

    const text = response.text || "";
    return text
      .split("\n")
      .map(s => s.replace(/^[*-•\d.]+\s*/, "").trim())
      .filter(s => s.length > 0)
      .slice(0, 3);
  } catch (error) {
    console.error("Suggestion Error:", error);
    return [];
  }
}
