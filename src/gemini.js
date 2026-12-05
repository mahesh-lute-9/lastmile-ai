const VALID_MODES = new Set(["walk", "auto", "bus", "cab", "other"]);

function fallbackReport(text) {
  return {
    mode: "other",
    issue: String(text ?? "").trim().slice(0, 60),
    location: "",
    waitMinutes: null,
  };
}

function stripMarkdownFences(raw) {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export async function parseReport(text) {
  const input = String(text ?? "").trim();
  if (!input) {
    return fallbackReport(text);
  }

  try {
    const apiKey = import.meta.env.VITE_GEMINI_KEY;
    if (!apiKey) {
      throw new Error("Missing VITE_GEMINI_KEY");
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const prompt = [
      "Parse this metro station onward-travel rider report (may be in English, Marathi, Hindi, or Hinglish).",
      'Return ONLY JSON: {"mode": "walk"|"auto"|"bus"|"cab"|"other", "issue": short string, "location": short string, "waitMinutes": number|null}.',
      `Report: ${JSON.stringify(input)}`,
    ].join("\n");

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== "string" || !rawText.trim()) {
      throw new Error("Empty Gemini response");
    }

    const cleaned = stripMarkdownFences(rawText);
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid parsed object");
    }

    const mode = VALID_MODES.has(parsed.mode) ? parsed.mode : "other";
    const issue =
      typeof parsed.issue === "string" && parsed.issue.trim()
        ? parsed.issue.trim().slice(0, 80)
        : input.slice(0, 60);
    const location =
      typeof parsed.location === "string" ? parsed.location.trim().slice(0, 60) : "";
    const waitMinutes =
      typeof parsed.waitMinutes === "number" && Number.isFinite(parsed.waitMinutes)
        ? Math.max(0, Math.round(parsed.waitMinutes))
        : null;

    return { mode, issue, location, waitMinutes };
  } catch {
    return fallbackReport(input);
  }
}
