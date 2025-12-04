import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import OpenAI from "openai";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// HEALTH CHECK
app.get("/", (req, res) => {
  res.send("Backend is running...");
});

// MAIN ENDPOINT
app.post("/edit", async (req, res) => {
  const { resume, coverLetter, jobDescription } = req.body;

  if (!resume && !coverLetter) {
    return res.status(400).json({ error: "Provide resume or coverLetter" });
  }

  const prompt = `
You are an expert resume + cover letter editor.

TASK:
1. Improve clarity, conciseness, tone, and grammar.
2. Strengthen action verbs and measurable impact.
3. Ensure ATS-friendly language.
4. If a job description is provided, tailor the content by:
   - Matching keywords
   - Emphasizing relevant skills
   - Aligning tone and accomplishments with role requirements

INPUT:
Resume:
${resume || "*none*"}

Cover Letter:
${coverLetter || "*none*"}

Job Description:
${jobDescription || "*none*"}

OUTPUT FORMAT (JSON):
{
  "improvedResume": "",
  "improvedCoverLetter": "",
  "notes": ""
}
`;

  try {
    const completion = await client.chat.completions.create({
      model: "gpt-4.1",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2
    });

    const text = completion.choices[0].message.content;
    const output = JSON.parse(text);

    res.json(output);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "AI processing failed", details: err });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
