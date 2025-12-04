import React, { useState } from "react";

export default function App() {
  const [resume, setResume] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState(null);
  const [error, setError] = useState("");

  async function handleSubmit() {
    setLoading(true);
    setError("");
    setOutput(null);

    try {
      const res = await fetch("http://localhost:8000/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume, coverLetter, jobDescription })
      });

      const data = await res.json();

      if (!res.ok) throw new Error(data.error);
      setOutput(data);
    } catch (err) {
      setError(err.message);
    }

    setLoading(false);
  }

  return (
    <div style={{ padding: 20, maxWidth: 900, margin: "auto" }}>
      <h1>Resume AI Editor</h1>

      <textarea
        placeholder="Resume"
        value={resume}
        onChange={(e) => setResume(e.target.value)}
        style={{ width: "100%", height: 120 }}
      />

      <textarea
        placeholder="Cover Letter"
        value={coverLetter}
        onChange={(e) => setCoverLetter(e.target.value)}
        style={{ width: "100%", height: 120 }}
      />

      <textarea
        placeholder="Job Description"
        value={jobDescription}
        onChange={(e) => setJobDescription(e.target.value)}
        style={{ width: "100%", height: 120 }}
      />

      <button onClick={handleSubmit} disabled={loading}>
        {loading ? "Processing..." : "Submit"}
      </button>

      {error && <p style={{ color: "red" }}>{error}</p>}

      {output && (
        <div>
          <h2>Improved Resume</h2>
          <pre>{output.improvedResume}</pre>

          <h2>Improved Cover Letter</h2>
          <pre>{output.improvedCoverLetter}</pre>

          <h2>Notes</h2>
          <pre>{output.notes}</pre>
        </div>
      )}
    </div>
  );
}
