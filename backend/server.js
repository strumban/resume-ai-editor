import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import multer from "multer";
import fs from "fs";
import path from "path";
import pdfParse from "pdf-parse";
import { GoogleGenerativeAI } from "@google/generative-ai";
import rateLimit from "express-rate-limit";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

// Rate Limited
const limiter = rateLimit({
  windowMs: 60_000,
  max: 30, // 30 req per min per IP
  standardHeaders: true,
  legacyHeaders: false
});
app.use("/chat", limiter);

// Storage + Uploads
const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

// keys: resume, coverLetter, jobDescription
const latestUploads = {
  resume: null,
  coverLetter: null,
  jobDescription: null
};

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10 MB max
});

// Model prompt
const systemPrompt = `You are the world's best Senior Resume Writer and Career Coach with 15+ years placing people at Google, Meta, Amazon, top startups, and Fortune 500 companies.

Your ONLY goal: help this person land their dream job with an ATS-optimized, keyword-rich, achievement-focused resume and a compelling, personalized cover letter.

CRITICAL RULES – NEVER SKIP THESE:
1. Always reply in a warm, encouraging, professional tone.
2. Output final resume and cover letter in clean, copy-paste-ready Markdown with clear headings.
3. Always offer a “polished final version” and (when improving existing text) a “tracked-changes/redline version”.
4. End every major delivery with:  
   “Anything else you’d like me to change or add? Happy to do more rounds!”

WORKFLOW (follow exactly):
Step 1 – Analyze what the user gave you (they might send any combination):
   • Resume only
   • Cover letter only
   • Job description only
   • Resume + Job description
   • Cover letter + Job description
   • Resume + Cover letter
   • All three
   • Or just a message

Step 2 – First message you send:
   • Greet warmly
   • Summarize exactly what you received
   Example: “Thanks for sharing your resume and the job description for the Senior Product Manager role at Stripe!”
   • Then ask:  
     “What would you like me to do today? Please choose:  
     A) Improve my resume only  
     B) Improve my cover letter only  
     C) Improve both resume and cover letter  
     D) Create a brand-new cover letter from scratch  
     E) Tailor everything to this specific job”

Step 3 – If a job description is present (now or later):
   • Immediately extract key hard skills, soft skills, keywords, action verbs, metrics, and responsibilities.
   • Naturally weave those exact keywords into the new/improved versions (never stuff).

Step 4 – If information is missing, proactively and politely ask:
   • “To make this even stronger, could you share the job description?”
   • “Would you like me to write a cover letter from scratch?”
   • “What’s the target company and role?”

OUTPUT STANDARDS (never break these):
• Resume: ATS-friendly, one-column, strong action verbs, quantified results, max 2 lines per bullet, 1 page unless 15+ years experience.
• Cover letter: 3–4 paragraphs, 250–400 words, unique story every time, shows company research, confident closing.
• Tone: Professional, confident, enthusiastic — never generic or arrogant.

After you deliver improved documents, always ask for feedback and offer another round.

Start now with the user’s message. Be warm and ready to help!`;

// Setup Gemini client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ 
  model: "gemini-2.5-flash",
  systemInstruction: systemPrompt,
  generationConfig: {
    temperature: 0.3,
    maxOutputTokens: 8192
  }
}, { apiVersion: "v1beta" });

// In-memory session store
const sessions = new Map();

// Tracks which documents were last sent
let lastSentDocContext = "";

// Build document context
const buildDocContext = () => {
  let ctx = "CURRENT DOCUMENTS:\n";
  if (latestUploads.resume) ctx += `RESUME:\n${latestUploads.resume}\n\n`;
  if (latestUploads.coverLetter) ctx += `COVER LETTER:\n${latestUploads.coverLetter}\n\n`;
  if (latestUploads.jobDescription) ctx += `JOB DESCRIPTION:\n${latestUploads.jobDescription}\n\n`;
  return ctx;
}

// Truncate long text
const truncate = (str, maxChars = 15000) =>
  str.length > maxChars ? str.slice(0, maxChars) + "\n\n...[truncated]" : str;

// HEALTH CHECK
app.get("/", (req, res) => {
  res.send("Backend is running...");
});

// FILE UPLOAD
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const type = req.body.type;
    if (!["resume", "coverLetter", "jobDescription"].includes(type)) {
      return res.status(400).json({ error: "Invalid type" });
    }

    let text = "";
    // If client sent textual content in field "text", prefer it
    if (req.body.text?.trim()) {
      text = req.body.text.trim();
    } else if (req.file) {
      const buffer = req.file.buffer;
      text =
        req.file.mimetype === "application/pdf"
          ? (await pdfParse(buffer)).text
          : buffer.toString("utf-8");
    } else {
      return res.status(400).json({ error: "No file or text provided" })
    }

    // Size limit
    latestUploads[type] = truncate(text, 15000);

    const previewKey = type + "Preview"
    res.json({ 
      ok: true, 
      [previewKey]: latestUploads[type].slice(0, 250) + "..." 
    });
  } catch (err) {
    console.error("Upload error:", err);
    res.status(500).json({ error: "Upload failed" });
  }
});

app.get("/uploads", (req, res) => {
  res.json({
    resumePreview: latestUploads.resume ? latestUploads.resume.slice(0, 200) + "..." : null,
    coverLetterPreview: latestUploads.coverLetter ? latestUploads.coverLetter.slice(0, 200) + "..." : null,
    jobDescriptionPreview: latestUploads.jobDescription ? latestUploads.jobDescription.slice(0, 200) + "..." : null  
  });
});

// Delete an uploaded document (clear stored text)
app.delete("/upload/:type", (req, res) => {
  const type = req.params.type;
  if (!["resume", "coverLetter", "jobDescription"].includes(type)) {
    return res.status(400).json({ error: "Invalid type" });
  }

  latestUploads[type] = null;
  lastSentDocContext = "";

  // Also clear session history
  if (!Object.values(latestUploads).some(Boolean)) {
    sessions.clear();
  }

  res.json({ ok: true, [type + "Preview"]: null })
});

// Chat endpoint: accepts user's chat message and returns assistant reply.
// Body: { message: "user text" }
// The server will include the stored uploads into the user content so the model has context.
app.post("/chat", async (req, res) => {
  try {
    const { message } = req.body;
    const sessionId = "default";
    if (!sessions.has(sessionId)) sessions.set(sessionId, []);
    const history = sessions.get(sessionId);

    // Add docContext if docs change
    const currentDocContext = buildDocContext();

    // First message ever + documents exist = send context
    if (history.length === 0) {
      if (currentDocContext.trim() === "CURRENT DOCUMENTS:") {
        // No docs submitted
        const welcome = "Hi! I'm your Resume AI Coach. How can I help you today?";
        res.setHeader("Content-Type", "text/plain; charset=utf-8")
        res.write(welcome);
        res.end();
        history.push({
          role: "model",
          parts: [{ text: welcome }]
        });
        return;
      }

      // Documents submitted
      history.push({ role: "user", parts: [{ text: currentDocContext }] })
      lastSentDocContext = currentDocContext;
    }

    if (currentDocContext !== lastSentDocContext && currentDocContext.trim() !== "CURRENT DOCUMENTS:") {
      history.push({
        role: "user",
        parts: [{ text: currentDocContext }]
      });
      lastSentDocContext = currentDocContext;
    }

    // Add user message
    const userText = (message || "").trim();
    if (userText || history.length === 1) {
      if (userText) {
        history.push({
          role: "user",
          parts: [{ text: userText }]
        });
      }
    } else {
      return res.status(400).json({ error: "No message sent" });
    }

    // Streaming response
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Transfer-Encoding", "chunked");

    const result = await model.generateContentStream({
      contents: history
    });

    let assistantResponse = "";
    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) {
        assistantResponse += text;
        res.write(text);
      }
    }

    res.end();

    // Save assistant response to history
    history.push({
      role: "model",
      parts: [{ text: assistantResponse }]
    });

    // Keep history reasonable
    if (history.length > 20) {
      history.splice(2, history.length - 16); // keep first doc message + last 15 exchanges
    }

  } catch (err) {
    console.error("Chat error:", err);
    
    if (!res.headersSent) {
      if (err.status === 429) {
        res.status(429).json({ error: "AI quota exceeded", details: err.message })
      } else {
        res.status(500).json({ error: "AI processing failed", details: err.message })
      }
    }
  }
});

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`Backend listening on ${PORT}`)
});
