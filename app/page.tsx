"use client";
import React, { useRef, useState } from "react";
import { motion } from "framer-motion";

// AIReviewerUI.tsx
export default function AIReviewerUI() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [code, setCode] = useState<string>("// paste or upload a file to begin\n");
  const [filename, setFilename] = useState<string>("snippet.js");
  const [mode, setMode] = useState<"review" | "tests">("review");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: string; content: string }>>([]);
  const [generatedTests, setGeneratedTests] = useState<string | null>(null);
  const [generatedTestFilename, setGeneratedTestFilename] = useState<string | null>(null);

  async function onUpload(file: File | null) {
    if (!file) return;
    setFilename(file.name);
    const txt = await file.text();
    setCode(txt);
  }

  async function onSubmit() {
    if (!code.trim()) return;
    setIsLoading(true);

    // Add a user message for context
    setMessages((m) => [...m, { role: "user", content: `Reviewing file: ${filename} (mode: ${mode})` }]);

    try {
      if (mode === "tests") {
        // Call generate-tests endpoint (non-streaming JSON)
        const res = await fetch("/api/generate-tests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code,
            language: inferLanguageFromFilename(filename),
            filename,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || "Generate-tests failed");
        }

        const data = await res.json();
        if (!data?.ok) throw new Error(data?.error || "No tests returned");

        // Push assistant message with generated tests
        setGeneratedTests(data.tests || "");
        setGeneratedTestFilename(data.filename || "generated-test.txt");
        setMessages((m) => [...m, { role: "assistant", content: data.tests || "(no tests)" }]);
      } else {
        // mode === 'review' -> stream from /api/review
        const res = await fetch("/api/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, filename }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || "Review failed");
        }

        // streaming
        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        let assistant = "";

        // ensure an assistant placeholder exists
        setMessages((cur) => {
          const last = cur[cur.length - 1];
          if (last && last.role === "assistant") return cur;
          return [...cur, { role: "assistant", content: "" }];
        });

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            assistant += chunk;

            // update latest assistant message in UI
            setMessages((cur) => {
              // find last assistant index
              const lastIndex = cur.map((c) => c.role).lastIndexOf("assistant");
              if (lastIndex >= 0) {
                const copy = [...cur];
                copy[lastIndex] = { role: "assistant", content: assistant };
                return copy;
              }
              return [...cur, { role: "assistant", content: assistant }];
            });
          }
        } else {
          // fallback if no streaming body
          const txt = await res.text();
          setMessages((m) => [...m, { role: "assistant", content: txt }]);
        }
      }
    } catch (err: any) {
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${err?.message ?? String(err)}` }]);
    } finally {
      setIsLoading(false);
    }
  }

  function clearAll() {
    setCode("");
    setFilename("snippet.js");
    setMessages([]);
    setGeneratedTests(null);
    setGeneratedTestFilename(null);
  }

  function downloadGeneratedTests() {
    if (!generatedTests) return;
    const blob = new Blob([generatedTests], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = generatedTestFilename || "generated_tests.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  function inferLanguageFromFilename(name: string) {
    const ext = (name.split(".").pop() || "").toLowerCase();
    if (ext === "py") return "python";
    if (ext === "ts" || ext === "js") return "javascript";
    return "javascript";
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-white to-zinc-50 p-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">AI Code Reviewer</h1>
            <p className="text-sm text-zinc-500">Fast, clear, and actionable code reviews with test generation</p>
          </div>

          <div className="flex gap-2 items-center">
            <label className="flex items-center gap-2 rounded-md bg-white/60 px-3 py-1 text-sm shadow-sm border">
              <input
                ref={fileRef}
                type="file"
                accept=".js,.ts,.py,.java,.txt,.json,.md"
                className="hidden"
                onChange={(e) => onUpload(e.target.files?.[0] ?? null)}
                disabled={isLoading}
              />
              <button
                onClick={() => fileRef.current?.click()}
                className="text-sm font-medium"
                aria-label="Upload file"
                disabled={isLoading}
              >
                Upload file
              </button>
            </label>

            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as any)}
              className="rounded-md border px-3 py-1 text-sm bg-white"
              aria-label="Mode"
            >
              <option value="review">Review</option>
              <option value="tests">Generate Tests</option>
            </select>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {/* editor column */}
          <section className="md:col-span-2">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder="filename"
                className="w-full rounded-md border px-3 py-2 text-sm"
              />

              <div className="flex items-center gap-2">
                <motion.button
                  onClick={onSubmit}
                  disabled={isLoading}
                  whileTap={{ scale: 0.98 }}
                  className="ml-auto inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-white shadow hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isLoading ? (
                    <svg
                      className="h-4 w-4 animate-spin"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="4" strokeOpacity="0.25" />
                      <path d="M22 12a10 10 0 00-10-10" stroke="white" strokeWidth="4" />
                    </svg>
                  ) : null}

                  <span className="text-sm font-medium">
                    {isLoading ? "Processing…" : mode === "review" ? "Review code" : "Generate tests"}
                  </span>
                </motion.button>

                <button onClick={clearAll} className="rounded-md border px-4 py-2 text-sm">
                  Clear
                </button>
              </div>
            </div>

            <div className="rounded-lg border bg-white p-3 shadow-sm">
              <label className="sr-only">Code editor</label>
              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={18}
                spellCheck={false}
                className="w-full resize-y rounded-md border-none bg-transparent font-mono text-sm leading-tight outline-none"
              />
            </div>

            <div className="mt-3 flex gap-2">
              <button
                onClick={() => navigator.clipboard.writeText(code)}
                className="rounded-md border px-3 py-2 text-sm"
              >
                Copy Code
              </button>
              <a
                download={filename}
                href={"data:text/plain;charset=utf-8," + encodeURIComponent(code)}
                className="rounded-md border px-3 py-2 text-sm"
              >
                Download
              </a>
              {generatedTests && (
                <button onClick={downloadGeneratedTests} className="rounded-md border px-3 py-2 text-sm ml-auto">
                  Download Generated Tests
                </button>
              )}
            </div>

            {generatedTestFilename && (
              <div className="mt-2 text-sm text-zinc-600">Generated test file: {generatedTestFilename}</div>
            )}
          </section>

          {/* messages column */}
          <aside className="flex flex-col gap-4">
            <div className="sticky top-6 rounded-lg border bg-zinc-50 p-3 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Conversation</h2>
                <span className="text-xs text-zinc-500">{messages.length} messages</span>
              </div>

              <div className="mt-3 max-h-[60vh] overflow-auto space-y-3">
                {messages.length === 0 ? (
                  <div className="text-sm text-zinc-500">No messages yet — submit code to get started.</div>
                ) : (
                  messages.map((m, i) => (
                    <article
                      key={i}
                      className={`flex gap-3 rounded-md p-3 ${m.role === "user" ? "bg-white border" : "bg-zinc-100 border"}`}
                    >
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
                        {m.role === "user" ? "U" : "A"}
                      </div>
                      <div className="flex-1 text-sm">
                        <div className="mb-1 text-xs text-zinc-500">{m.role === "user" ? "You" : "Assistant"}</div>
                        <pre className="whitespace-pre-wrap break-words text-sm">{m.content}</pre>
                      </div>
                      <div className="flex items-start gap-1">
                        <button
                          onClick={() => navigator.clipboard.writeText(m.content)}
                          className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-200"
                          aria-label="Copy message"
                        >
                          Copy
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-lg border bg-white p-3 shadow-sm">
              <h3 className="text-sm font-semibold">Quick tips</h3>
              <ul className="mt-2 space-y-1 text-sm text-zinc-600">
                <li>• Upload a single file (or paste content)</li>
                <li>• Try different modes for tests vs reviews</li>
                <li>• Use the download button to save suggested changes</li>
              </ul>
            </div>
          </aside>
        </div>

        <footer className="mt-8 text-center text-xs text-zinc-400">Built with ❤️ — keep improving your prompts for better results</footer>
      </div>
    </main>
  );
}
