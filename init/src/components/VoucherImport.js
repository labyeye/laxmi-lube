import React, { useState } from "react";
import { FaFileUpload } from "react-icons/fa";

const URL = "https://backend.laxmilube.in/api/collections/import-verify";

// matches the page's "Apply" button
export const pill = {
  position: "relative",
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "0.5rem 1.2rem",
  borderRadius: 999,
  border: "1px solid var(--nb-border)",
  background: "rgba(255, 255, 255, 0.6)",
  color: "var(--nb-ink)",
  fontSize: "0.9rem",
  fontWeight: 500,
  whiteSpace: "nowrap",
  margin: 0,
};

export default function VoucherImport({ onDone }) {
  const [file, setFile] = useState(null);
  const [data, setData] = useState(null); // { committed, results }
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total }

  const send = async (f, commit) => {
    const form = new FormData();
    form.append("file", f);
    setBusy(true);
    setProgress({ done: 0, total: 0 });
    try {
      // fetch (not axios) so progress lines can be read as they arrive
      const res = await fetch(`${URL}?commit=${commit}`, {
        method: "POST",
        body: form,
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let last = null;
      for (;;) {
        const { value, done } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = done ? "" : lines.pop();
        for (const line of lines.filter(Boolean)) {
          last = JSON.parse(line);
          if (!last.results && !last.message) setProgress(last);
        }
        if (done) break;
      }
      if (!last?.results) throw new Error(last?.message);
      setData(last);
      if (commit) onDone();
    } catch (err) {
      alert(err.message || "Import failed");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const count = (s) => data.results.filter((r) => r.status === s).length;
  const cell = { padding: "4px 8px", borderBottom: "1px solid #ddd", textAlign: "left" };

  return (
    <>
      <label style={{ ...pill, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>
        <FaFileUpload />
        {busy ? "Checking..." : "Import Excel"}
        <input
          style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
          type="file"
          accept=".xlsx,.xls"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files[0];
            e.target.value = ""; // allow picking the same file again
            if (!f) return;
            setFile(f);
            send(f, false);
          }}
        />
      </label>

      {progress && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1001, display: "grid", placeItems: "center", color: "#222" }}
        >
          <div style={{ background: "#fff", borderRadius: 8, padding: 24, width: "min(360px, 90vw)", textAlign: "center" }}>
            <h4>Checking data...</h4>
            <p>{progress.total ? `${progress.done}/${progress.total}` : "Uploading file..."}</p>
            <progress style={{ width: "100%" }} max={progress.total || 1} value={progress.total ? progress.done : undefined} />
          </div>
        </div>
      )}

      {data && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "grid", placeItems: "center", color: "#222" }}
        >
          <div style={{ background: "#fff", borderRadius: 8, padding: 16, width: "min(900px, 95vw)", maxHeight: "90vh", overflow: "auto" }}>
            <h3>{data.committed ? "Verification done" : "Preview (nothing saved yet)"}</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, marginBottom: 12 }}>
              {[
                ["Total", data.results.length, "#eef2ff"],
                ["Matched", count("matched"), "#e8f8ee"],
                ["Skipped", count("skipped"), "#f3f4f6"],
                ["Not verified", count("unmatched"), "#fdecec"],
              ].map(([label, value, background]) => (
                <div key={label} style={{ background, borderRadius: 8, padding: 12 }}>
                  <div style={{ fontSize: 13 }}>{label}</div>
                  <div style={{ fontSize: 24, fontWeight: 600 }}>{value}</div>
                </div>
              ))}
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  {["Voucher No", "Party", "Amount", "Status", "Bills / Reason"].map((h) => (
                    <th key={h} style={cell}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.results.map((r, i) => (
                  <tr key={i} style={{ background: { matched: "#e8f8ee", unmatched: "#fdecec" }[r.status] }}>
                    <td style={cell}>{r.voucherNo}</td>
                    <td style={cell}>{r.party}</td>
                    <td style={cell}>{r.amount}</td>
                    <td style={cell}>{r.status === "unmatched" ? "not verified" : r.status}</td>
                    <td style={cell}>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: 12, display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button style={pill} onClick={() => setData(null)} disabled={busy}>Close</button>
              {!data.committed && count("matched") + count("unmatched") > 0 && (
                <button style={{ ...pill, background: "var(--nb-blue)", color: "var(--nb-white)" }} onClick={() => send(file, true)} disabled={busy}>
                  Save: {count("matched")} verified, {count("unmatched")} not verified
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
