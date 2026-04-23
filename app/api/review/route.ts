// app/api/review/route.ts
import { NextRequest } from "next/server";
import { openai } from "@/lib/openai";

export const runtime = "nodejs";

type MessageRole = "system" | "user" | "assistant" | "function";

type Message = {
  role: MessageRole;
  content?: string;
  // `name` is only required for function messages in some SDKs — make it optional here
  name?: string;
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { code, filename = "file", mode = "review" } = body ?? {};

    if (!code || typeof code !== "string") {
      return new Response("No code provided", { status: 400 });
    }

    const system: Message = {
      role: "system",
      content:
        "You are a senior software engineer and code reviewer. Give clear, actionable code review feedback: bugs, security issues, performance and readability tips. When asked, generate unit tests (prefer jest for JS/ts, pytest for python). Include code samples where helpful.",
    };

    const userMessage: Message = {
      role: "user",
      content:
        mode === "review"
          ? `Please review the following file (${filename}). Provide:\n- A concise summary of what the code does\n- Bug/vulnerability risks (if any)\n- Suggestions to improve readability, structure, or performance\n- Example fixes or refactorings (show code)\nRespond in plain text. Do NOT include JSON. File contents below:\n\n${code}`
          : `Generate unit tests for the following file (${filename}). Prefer Jest for JS/TS and pytest for Python if applicable. Mark test file name suggestion and include setup if needed. File contents:\n\n${code}`,
    };

    // Cast to any only here to satisfy the SDK method signature — we've already typed our messages.
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [system, userMessage] as any,
      stream: true,
    });

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of response) {
            const content = chunk.choices?.[0]?.delta?.content || "";
            if (content) controller.enqueue(encoder.encode(content));
          }
        } catch (err) {
          controller.error(err);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    });
  } catch (err: any) {
    console.error("Review error:", err);
    return new Response(String(err?.message ?? err), { status: 500 });
  }
}
