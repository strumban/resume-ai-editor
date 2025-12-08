import React, { useEffect, useState, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { uploadFile, deleteUpload, getUploads, sendChatStreaming } from "./api";

export default function App() {
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState([]); // { role: "user" | "assistant", text: string }
  const [uploads, setUploads] = useState({
    resumePreview: null,
    coverLetterPreview: null,
    jobDescriptionPreview: null
  });
  const [fileInputs, setFileInputs] = useState({
    resume: null,
    coverLetter: null,
    jobDescription: null
  });
  const [textInputs, setTextInputs] =  useState({
    resume: "",
    coverLetter: "",
    jobDescription: ""
  });
  const [inputKeys, setInputKeys] = useState({
    resume: 0,
    coverLetter: 0,
    jobDescription: 0
  });
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef(null);

  // Auto-scroll to bottom
  useEffect(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), [chat]);

  // Load chat from localStorage
  useEffect(() => {
    const saved = localStorage.getItem("resume-ai-chat");
    if (saved) setChat(JSON.parse(saved));
    refreshUploads();
  }, []);

  // Save chat on change
  useEffect(() => {
    localStorage.setItem("resume-ai-chat", JSON.stringify(chat));
  }, [chat]);

  async function refreshUploads() {
    const u = await getUploads();
    setUploads(u);
  }

  const handleFileChange = (e, key) => {
    setFileInputs((prev) => ({ ...prev, [key]: e.target.files[0] || null }));
  };

  const handleTextChange = (e, key) => {
    setTextInputs((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const handleUpload = async (key) => {
    const file = fileInputs[key];
    const text = textInputs[key]?.trim();

    if (!file && !text) {
      alert("Please choose a file or paste text.");
      return;
    }

    setLoading(true);
    try {
      await uploadFile(key, file, text);

      // Clear local inputs
      setFileInputs((prev) => ({ ...prev, [key]: null }));
      setTextInputs((prev) => ({ ...prev, [key]: "" }));
      await refreshUploads();
    } catch (err) {
      alert("Upload failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (key) => {
    if (!confirm(`Delete uploaded ${key}? This will remove it from model context.`)) return;

    setLoading(true);
    try {
      await deleteUpload(key);

      setInputKeys(prev => ({ ...prev, [key]: prev[key] + 1 }));
      
      setFileInputs(prev => ({ ...prev, [key]: null }));

      await refreshUploads();
    } catch (err) {
      alert("Delete failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!message.trim() && !Object.values(uploads).some(Boolean)) {
      alert("Send a message or upload at least one document first.");
      return;
    }

    const userMsg = message.trim() || "Please help me with my uploaded documents.";
    setMessage(userMsg);
    setMessage("");
    setLoading(true);

    // Add placeholder for assistant reply
    setChat((prev) => [...prev, { role: "assistant", text: "" }]);

    await sendChatStreaming(
      userMsg,
      (chunk) => {
        setChat((prev) => {
          const newChat = [...prev];
          newChat[newChat.length - 1].text += chunk;
          return newChat;
        });
      },
      (err) => {
        if (err) {
          setChat((prev) => {
            const newChat = [...prev];
            newChat[newChat.length - 1].text = "Error: Could not reach AI.";
            return newChat;
          });
        }
        setLoading(false);
      }
    );
  };

  const displayName = {
    resume: "Resume",
    coverLetter: "Cover Letter",
    jobDescription: "Job Description"
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto p-4">
        <h1 className="text-4xl font-bold text-center my-8 text-indigo-700">
          Resume & Cover Letter AI Assistant
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chat Panel */}
          <div className="bg-white rounded-xl shadow-lg flex flex-col h-[85vh]">
            <div className="p-4 border-b">
              <h2 className="text-2xl font-semibold">Chat</h2>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {chat.length === 0 && (
                <p className="text-gray-500 text-center">
                  Upload your resume or job description and ask me to improve it!
                </p>
              )}
              {chat.map((m, i) => (
                <div
                  key={i}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-lg p-4 rounded-2xl shadow ${
                      m.role === "user"
                        ? "bg-indigo-600 text-white"
                        : "bg-gray-100 text-gray-900"
                    }`}
                  >
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {m.text || "..."}
                    </ReactMarkdown>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <div className="p-4 border-t">
              <textarea
                className="w-full p-3 border rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
                rows={3}
                placeholder="Ask me to tailor your resume, write a cover letter, etc..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />
              <div className="flex gap-3 mt-3">
                <button
                  onClick={handleSend}
                  disabled={loading}
                  className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? "Thinking..." : "Send"}
                </button>
                <button
                  onClick={() => setMessage("")}
                  className="px-4 py-2 border rounded-lg hover:bg-gray-100"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {/* Uploads Panel */}
          <div className="space-y-4">
            <h2 className="text-2xl font-semibold mb-4">Document Uploads</h2>

            {["resume", "coverLetter", "jobDescription"].map((key) => (
              <div key={key} className="bg-white p-5 rounded-xl shadow">
                <h3 className="font-medium text-lg mb-3">{displayName[key]}</h3>

                <input
                  key={inputKeys[key]}
                  type="file"
                  accept=".pdf,.txt,.md"
                  onChange={(e) => handleFileChange(e, key)}
                  className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                />

                <textarea
                  placeholder={`Or paste ${displayName[key].toLowerCase()} here...`}
                  className="mt-3 w-full p-3 border rounded-lg"
                  rows={4}
                  value={textInputs[key]}
                  onChange={(e) => handleTextChange(e, key)}
                />

                <div className="flex gap-3 my-3">
                  <button
                    onClick={() => handleUpload(key)}
                    disabled={loading}
                    className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded"
                  >
                    Upload
                  </button>
                  <button
                    onClick={() => handleDelete(key)}
                    disabled={loading || !uploads[key + "Preview"]}
                    className="px-4 py-2 border rounded hover:bg-red-50 text-red-600"
                  >
                    Delete
                  </button>
                </div>

                <div className="text-sm">
                  <strong>Preview:</strong>
                  <p className="mt-1 text-gray-600 whitespace-pre-wrap text-xs">
                    {uploads[key + "Preview"] || <i>No {displayName[key].toLowerCase()} uploaded</i>}
                  </p>
                </div>
              </div>
            ))}

            <button
              onClick={refreshUploads}
              className="w-full py-3 bg-gray-100 rounded-lg hover:bg-gray-200"
            >
              Refresh Previews
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
