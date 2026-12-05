import React, { useState } from "react";
import axios from "axios";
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

  const send = async (f, commit) => {
    const form = new FormData();
    form.append("file", f);
    setBusy(true);
    try {
      const res = await axios.post(`${URL}?commit=${commit}`, form, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      setData(res.data);
      if (commit) onDone();
    } catch (err) {
      alert(err.response?.data?.message || "Import failed");
    } finally {
      setBusy(false);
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

      {data && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "grid", placeItems: "center", color: "#222" }}
        >
          <div style={{ background: "#fff", borderRadius: 8, padding: 16, width: "min(900px, 95vw)", maxHeight: "90vh", overflow: "auto" }}>
            <h3>{data.committed ? "Verification done" : "Preview (nothing saved yet)"}</h3>
            <p>
              Matched: {count("matched")} | Unmatched: {count("unmatched")} | Skipped: {count("skipped")}
            </p>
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
                    <td style={cell}>{r.status}</td>
                    <td style={cell}>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: 12, display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button style={pill} onClick={() => setData(null)} disabled={busy}>Close</button>
              {!data.committed && count("matched") > 0 && (
                <button style={{ ...pill, background: "var(--nb-blue)", color: "var(--nb-white)" }} onClick={() => send(file, true)} disabled={busy}>
                  Verify {count("matched")} vouchers
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
