// app/api/generate-tests/route.ts
import { NextRequest } from "next/server";
import OpenAI from "openai";

export const runtime = "nodejs";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

type Payload = {
  code: string;
  language: "javascript" | "python" | string;
  filename?: string;
  targetFramework?: string; // e.g., "jest" or "pytest"
  instructions?: string; // optional extra instructions from user
};

function buildPrompt({ code, language, filename, targetFramework, instructions }: Payload) {
  const lang = language?.toLowerCase();
  const framework = targetFramework?.toLowerCase() ??
    (lang === "python" ? "pytest" : "jest");

  // Short prompt template — tweak for more style/strictness
  return [
    `You are an AI assistant that writes unit tests.`,
    `Language: ${language}`,
    `Test Framework: ${framework}`,
    filename ? `Original filename: ${filename}` : "",
    `Requirements:`,
    `- Read the provided source code and generate a set of unit tests that validate key behaviors, edge cases, and error conditions.`,
    `- Provide only the test file contents, no extra commentary. Wrap tests in the idiomatic structure for ${framework}.`,
    `- If helper functions are needed for mocking/stubbing, include them in the test file.`,
    instructions ? `Extra instructions: ${instructions}` : "",
    `Source code:\n\`\`\`\n${code}\n\`\`\``,
    `Return: A single code file text (no extra commentary). Start with a single line comment naming the generated test filename (e.g. "// tests/myModule.test.js") then the test file contents.`
  ].filter(Boolean).join("\n\n");
}

export async function POST(req: NextRequest) {
  try {
    const body: Payload = await req.json();

    if (!body?.code) {
      return new Response("No code provided", { status: 400 });
    }

    const prompt = buildPrompt(body);

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "You are a helpful developer assistant that writes thorough unit tests." },
        { role: "user", content: prompt },
      ],
      temperature: 0.2,
      max_tokens: 1500,
    });

    const text = completion.choices?.[0]?.message?.content ?? "";

    // Try to detect filename line if the assistant included it
    const firstLine = text.split("\n", 1)[0] ?? "";
    let suggestedFilename = "";
    if (firstLine.startsWith("//")) {
      suggestedFilename = firstLine.replace("//", "").trim();
    } else if (body.filename) {
      suggestedFilename = `tests/${body.filename.replace(/\.(js|ts|py)$/, "")}.test.${body.language === "python" ? "py" : "js"}`;
    } else {
      suggestedFilename = body.language === "python" ? "tests/generated_test.py" : "tests/generated.test.js";
    }

    // Return plain text and filename metadata as JSON
    return new Response(JSON.stringify({ ok: true, filename: suggestedFilename, tests: text }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("generate-tests error:", err);
    return new Response(JSON.stringify({ ok: false, error: err.message ?? String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
