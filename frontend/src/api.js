const BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

export async function uploadFile(type, file, text = "") {
  const form = new FormData();
  form.append("type", type);
  if (file) form.append("file", file);
  if (text.trim()) form.append("text", text.trim());

  const res = await fetch(`${BASE}/upload`, {
    method: "POST",
    body: form
  });
  return res.json();
}

export async function deleteUpload(type) {
  const res = await fetch(`${BASE}/upload/${type}`, { method: "DELETE" });
  return res.json();
}

export async function getUploads() {
  const res = await fetch(`${BASE}/uploads`);
  return res.json();
}

export async function sendChatStreaming(message, onChunk, onComplete) {
  const res = await fetch(`${BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: message.trim() || " " })
  });

  if (!res.ok || !res.body) {
    onComplete(new Error("Network error"));
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n");

      while (boundary !== -1) {
        const chunk = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 1);
        if (chunk.trim()) onChunk(chunk);
        boundary = buffer.indexOf("\n");
      }
    }

    //Flush remaining
    if (buffer.trim()) onChunk(buffer);
  } catch (err) {
    onComplete(err);
  } finally {
    onComplete();
  }
}
