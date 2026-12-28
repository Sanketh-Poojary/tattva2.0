export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured in Vercel" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const subjectLock = body.subjectLock || body.subject || "auto";
    const imageField = body.imageBase64 || body.image || body.photo || "";

    if (!imageField) {
      return res.status(400).json({ error: "Missing image data" });
    }

    const trimmed = String(imageField).trim();
    const match = trimmed.match(/^data:(image\/[-a-zA-Z0-9.+]+);base64,([\s\S]+)$/);
    if (trimmed.startsWith("data:") && !match) {
      return res.status(400).json({ error: "Invalid base64 image data URL" });
    }

    const mimeType = match ? match[1] : body.mimeType || "image/jpeg";
    const base64Data = (match ? match[2] : trimmed).replace(/\s+/g, "");
    if (!base64Data) {
      return res.status(400).json({ error: "Missing image data" });
    }
    if (base64Data.length > 6_500_000) {
      return res.status(413).json({ error: "Image payload too large" });
    }

    const prompt = [
      "Identify the organism in this image for a biodiversity explorer.",
      `Subject lock hint: ${subjectLock}.`,
      "If the image shows a human selfie, indoor clutter, or non-biological object, set isOrganism to false.",
      "Otherwise return strict JSON with keys: isOrganism (boolean), commonName (string), scientificName (string), kingdom (string), confidence (number 0-1), notes (string)."
    ].join(" ");

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64Data } }
            ]
          }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    const data = await geminiRes.json().catch(() => ({}));
    if (!geminiRes.ok) {
      return res.status(geminiRes.status).json({
        error: data?.error?.message || "Gemini API error"
      });
    }

    const rawText = (data?.candidates?.[0]?.content?.parts || [])
      .map((part) => part?.text || "")
      .join("")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim() || "{}";

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { isOrganism: false, commonName: "", scientificName: "", notes: rawText };
    }

    const found = Boolean(parsed.isOrganism) && Boolean(parsed.scientificName || parsed.commonName);

    return res.status(200).json({
      ...parsed,
      found,
      isOrganism: found,
      candidates: found
        ? [{
            commonName: parsed.commonName,
            scientificName: parsed.scientificName,
            confidence: parsed.confidence ?? 0.7
          }]
        : []
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
