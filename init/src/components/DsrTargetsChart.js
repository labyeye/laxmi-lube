// Each DSR's current target against what they have achieved so far.
import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { Line } from "react-chartjs-2";
import { Segmented, inr } from "./rewards/RewardsUI";

const METRICS = [
  ["collection_value", "Collection"],
  ["order_value", "Orders"],
];

const DsrTargetsChart = () => {
  const [targets, setTargets] = useState(null);
  const [failed, setFailed] = useState(false);
  const [metric, setMetric] = useState("collection_value");

  useEffect(() => {
    const now = new Date().toISOString();
    axios
      .get("https://backend.laxmilube.in/api/gamification/targets", {
        params: { status: "active", from: now, to: now },
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((r) => setTargets(Array.isArray(r.data) ? r.data : []))
      .catch(() => setFailed(true));
  }, []);

  // One point per DSR; several running targets of the same kind add up.
  const byStaff = new Map();
  (targets || [])
    .filter((t) => t.metric === metric)
    .forEach((t) => {
      const key = t.staff?._id || t.staff;
      const row = byStaff.get(key) || { name: t.staff?.name || "Unknown", target: 0, achieved: 0 };
      row.target += t.targetAmount || 0;
      row.achieved += t.achieved || 0;
      byStaff.set(key, row);
    });
  const rows = [...byStaff.values()].sort((a, b) => a.name.localeCompare(b.name));

  const line = (label, key, color, extra) => ({
    label,
    data: rows.map((r) => r[key]),
    borderColor: color,
    backgroundColor: color,
    borderWidth: 2,
    pointRadius: 4,
    tension: 0,
    ...extra,
  });

  const message = failed
    ? "Could not load targets"
    : !targets
      ? "Loading targets"
      : !rows.length && "No running targets of this kind";

  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <Segmented label="Target type" value={metric} onChange={setMetric} options={METRICS} />
        <Link to="/admin/rewards" style={{ color: "var(--nb-blue)", fontSize: 14 }}>
          Manage targets
        </Link>
      </div>
      <div style={{ height: 320, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {message || (
          <div style={{ width: "100%", height: "100%" }}>
            <Line
              data={{
                labels: rows.map((r) => r.name),
                datasets: [
                  line("Target", "target", "#14284b", { borderDash: [6, 4] }),
                  line("Achieved", "achieved", "#c8962c"),
                ],
              }}
              options={{
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                scales: {
                  x: { offset: true, grid: { display: false } },
                  y: { beginAtZero: true, ticks: { callback: (v) => inr(v) } },
                },
                plugins: {
                  legend: { position: "bottom", labels: { usePointStyle: true, pointStyle: "circle", boxHeight: 8 } },
                  tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${inr(c.parsed.y)}` } },
                },
              }}
            />
          </div>
        )}
      </div>
    </>
  );
};

export default DsrTargetsChart;
