export const getDesignAdvice = async (apiKey: string, layoutData: any) => {
  if (!apiKey) throw new Error("API Key is missing");
  
  const prompt = `
    You are a professional video design consultant. Analyze the following layout data for a music video visualizer and provide constructive feedback on composition, color balance, and spacing.
    
    Layout Data:
    ${JSON.stringify(layoutData, null, 2)}
    
    Provide 3 specific, actionable tips to improve the visual aesthetic. Keep it concise.
  `;

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(`Gemini API Error: ${response.status} ${errorData.error?.message || response.statusText}`);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "No advice returned.";
};

export const analyzeLoopFrame = async (apiKey: string, imageBase64: string) => {
  if (!apiKey) throw new Error("API Key is missing");
  
  // Remove data URL prefix if present
  const base64Data = imageBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, '');

  const prompt = "Analyze this image frame for a Lo-Fi music video loop. Describe the mood, lighting, and suggest if this is a good point to loop (e.g., is there movement that would jerk?). Keep it brief.";

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inlineData: { mimeType: "image/png", data: base64Data } }
        ]
      }]
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(`Gemini API Error: ${response.status} ${errorData.error?.message || response.statusText}`);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "No analysis returned.";
};
