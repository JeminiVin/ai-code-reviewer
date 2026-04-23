// app/api/upload/route.ts
import { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file") as File | null;

    if (!file) return new Response("No file uploaded", { status: 400 });

    // for code/text files, just read text
    const name = file.name;
    const buf = await file.arrayBuffer();
    const text = new TextDecoder().decode(buf);

    // Save to memory or persist (example keeps in memory by returning content)
    // You could persist to a DB or tmp FS in production.
    return new Response(JSON.stringify({ ok: true, name, text }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("Upload error:", err);
    return new Response(String(err?.message ?? err), { status: 500 });
  }
}
