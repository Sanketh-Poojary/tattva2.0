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
    const subjectLock = body.subjectLock || "auto";
    const imageField = body.imageBase64 || body.image || body.photo || "";

    if (!imageField) {
      return res.status(400).json({ error: "Missing image data" });
    }

    // Supports either raw base64 or a "data:image/jpeg;base64,..." data URL
    const match = imageField.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    const mimeType = match ? match[1] : body.mimeType || "image/jpeg";
    const base64Data = match ? match[2] : imageField;

    const prompt = [
      "Identify the organism in this image for a biodiversity explorer.",
      `Subject lock hint: ${subjectLock}.`,
      "If the image shows a human selfie, indoor clutter, or non-biological object, set isOrganism to false.",
      "Otherwise return strict JSON with keys: isOrganism (boolean), commonName (string), scientificName (string), kingdom (string), confidence (number 0-1), notes (string)."
    ].join(" ");

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json"
          }
        })
      }
    );

    const data = await geminiRes.json();
    if (!geminiRes.ok) {
      return res.status(geminiRes.status).json({
        error: data?.error?.message || "Gemini API error"
      });
    }

    const rawText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { isOrganism: true, commonName: "Unparsed response", notes: rawText };
    }

    return res.status(200).json({
      ...parsed,
      candidates: parsed.scientificName
        ? [{ commonName: parsed.commonName, scientificName: parsed.scientificName, confidence: parsed.confidence ?? 0.7 }]
        : []
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
