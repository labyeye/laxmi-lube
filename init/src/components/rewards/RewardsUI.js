// Shared UI for the staff rewards pages (admin + staff).
// Quiet neutral chrome, one accent (the brand blue), figures in mono.
// Signature: milestone notches on every target bar.
import React from "react";
import styled, { keyframes } from "styled-components";
import { LuGift } from "react-icons/lu";

export const T = {
  ink: "var(--nb-ink)", // primary text
  text2: "#4b5563", // secondary text
  muted: "#6b7280", // meta, captions, icons
  accent: "var(--nb-blue)",
  gold: "var(--nb-gold)",
  surface: "var(--nb-cream)",
  raised: "var(--nb-muted)",
  page: "#fafafa",
  line: "rgba(31, 41, 55, 0.08)",
  lineStrong: "rgba(31, 41, 55, 0.14)",
  pos: "#16a34a",
  neg: "#dc2626",
  warn: "#b45309",
  mono: 'ui-monospace, "SF Mono", "IBM Plex Mono", Menlo, Consolas, monospace',
  ease: "cubic-bezier(0.22, 1, 0.36, 1)",
};

export const FILE_BASE = "https://backend.laxmilube.in/";
export const imgUrl = (p) => (p ? FILE_BASE + String(p).replace(/\\/g, "/").replace(/^\/+/, "") : "");
export const REWARD_TYPES = { cash: "Cash bonus", voucher: "Voucher", gift: "Gift item", leave: "Paid leave", other: "Other" };

export const inr = (n) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
export const pts = (n) => Math.round(n || 0).toLocaleString("en-IN");
export const plural = (n, word) => `${pts(n)} ${word}${Math.abs(Math.round(n)) === 1 ? "" : "s"}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const shortDate = (v) => {
  const d = new Date(v);
  return isNaN(d) ? "—" : `${d.getDate()} ${MON[d.getMonth()]}`;
};
export const shortDateTime = (v) => {
  const d = new Date(v);
  if (isNaN(d)) return "—";
  return `${d.getDate()} ${MON[d.getMonth()]}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
export const monthTitle = (d = new Date()) => `${MONTH_FULL[d.getMonth()]} ${d.getFullYear()}`;
// "1–31 Dec 2026", or "15 Nov – 14 Dec 2026" across months
export const periodLabel = (a, b) => {
  const s = new Date(a), e = new Date(b);
  if (isNaN(s) || isNaN(e)) return "—";
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
    return `${s.getDate()}–${e.getDate()} ${MON[e.getMonth()]} ${e.getFullYear()}`;
  }
  return `${s.getDate()} ${MON[s.getMonth()]} – ${e.getDate()} ${MON[e.getMonth()]} ${e.getFullYear()}`;
};

// ── Milestone bar (the signature) ─────────────────────────────────────────
// The track spans 0 → max(100, highest milestone %), so over-achievement
// levels have room. Each milestone gets a notch; reached notches are filled.
export const MilestoneBar = ({ percent, milestones = [], compact }) => {
  const scale = Math.max(100, ...milestones.map((m) => Number(m.percent) || 0));
  const fill = Math.max(0, Math.min(percent || 0, scale)) / scale;
  return (
    <Bar $compact={compact} role="img" aria-label={`${(percent || 0).toFixed(0)}% of target`}>
      <Track>
        <Fill style={{ transform: `scaleX(${fill})` }} />
      </Track>
      {scale > 100 && <TargetMark style={{ left: `${(100 / scale) * 100}%` }} title="100% of target" />}
      {milestones.map((m) => (
        <Notch
          key={m._id || m.percent}
          style={{ left: `${(Math.min(m.percent, scale) / scale) * 100}%` }}
          $state={m.reached ? "done" : m.missed ? "missed" : "open"}
          title={`${m.label}: ${inr(m.amount)}${m.dueDate ? ` by ${shortDate(m.dueDate)}` : ""} · +${pts(m.bonusPoints)} points${m.reached ? " · reached" : m.missed ? " · missed" : ""}`}
        />
      ))}
    </Bar>
  );
};

const Bar = styled.div`
  position: relative;
  height: ${(p) => (p.$compact ? 16 : 20)}px;
  display: flex;
  align-items: center;
`;
const Track = styled.div`
  position: relative;
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: ${T.raised};
  box-shadow: inset 0 0 0 1px ${T.line};
  overflow: hidden;
`;
const Fill = styled.div`
  position: absolute;
  inset: 0;
  background: ${T.gold};
  transform-origin: left center;
  transition: transform 500ms ${T.ease};
`;
const TargetMark = styled.span`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: ${T.lineStrong};
`;
const Notch = styled.span`
  position: absolute;
  top: 50%;
  width: 8px;
  height: 8px;
  margin: -4px 0 0 -4px;
  border-radius: 50%;
  box-sizing: border-box;
  background: ${(p) => (p.$state === "done" ? T.ink : T.surface)};
  border: 1.5px solid ${(p) => (p.$state === "done" ? T.ink : T.muted)};
  ${(p) => p.$state === "missed" && "border-style: dashed;"}
`;

// ── Status pill with a dot ────────────────────────────────────────────────
const STATUS_DOT = { Pending: T.warn, Approved: T.accent, Fulfilled: T.pos, Rejected: T.neg, Cancelled: T.muted };
const STATUS_LABEL = { Fulfilled: "Given" };
export const Status = ({ s }) => (
  <StatusPill>
    <Dot style={{ background: STATUS_DOT[s] || T.muted }} />
    {STATUS_LABEL[s] || s}
  </StatusPill>
);
const StatusPill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  background: ${T.raised};
  color: ${T.text2};
  font-size: 12px;
  white-space: nowrap;
`;
const Dot = styled.span`width: 6px; height: 6px; border-radius: 50%; flex: none;`;

// ── Reward photo with a calm fallback ─────────────────────────────────────
export const RewardPhoto = ({ src, alt, size, ratio }) => (
  <PhotoBox style={size ? { width: size, height: size } : { aspectRatio: ratio || "4 / 3" }} $small={!!size && size < 64}>
    {src ? <img src={imgUrl(src)} alt={alt || ""} loading="lazy" /> : <LuGift size={size && size < 64 ? 16 : 24} strokeWidth={1.5} aria-hidden />}
  </PhotoBox>
);
const PhotoBox = styled.div`
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: ${(p) => (p.$small ? 8 : 12)}px;
  background: ${T.raised};
  box-shadow: inset 0 0 0 1px ${T.line};
  color: ${T.muted};
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;

// ── Segmented control ─────────────────────────────────────────────────────
export const Segmented = ({ value, onChange, options, label }) => (
  <Seg role="radiogroup" aria-label={label}>
    {options.map(([v, l]) => (
      <SegBtn key={v} type="button" role="radio" aria-checked={value === v} $on={value === v} onClick={() => onChange(v)}>
        {l}
      </SegBtn>
    ))}
  </Seg>
);
const Seg = styled.div`
  display: inline-flex;
  padding: 2px;
  gap: 2px;
  border-radius: 8px;
  background: ${T.raised};
  box-shadow: inset 0 0 0 1px ${T.line};
`;
const SegBtn = styled.button`
  height: 28px;
  padding: 0 12px;
  border: none;
  border-radius: 6px;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  color: ${(p) => (p.$on ? T.ink : T.text2)};
  background: ${(p) => (p.$on ? T.surface : "transparent")};
  box-shadow: ${(p) => (p.$on ? `0 1px 2px rgba(0,0,0,0.06), inset 0 0 0 1px ${T.line}` : "none")};
  transition: background-color 150ms ${T.ease}, color 150ms ${T.ease};
  &:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 1px; }
`;

// ── Primitives ────────────────────────────────────────────────────────────
// Figures use the interface font with tabular digits so columns line up.
export const Figure = styled.span`
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
`;
export const Delta = styled(Figure)`color: ${(p) => (p.$up ? T.pos : T.neg)};`;

const ctrl = `
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  white-space: nowrap;
  transition: background-color 150ms ${T.ease}, border-color 150ms ${T.ease}, color 150ms ${T.ease}, transform 120ms ${T.ease};
  &:active:not(:disabled) { transform: scale(0.98); }
  &:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 2px; }
  &:disabled { cursor: not-allowed; }
`;
export const PrimaryBtn = styled.button`
  ${ctrl}
  border: 1px solid transparent;
  background: ${T.accent};
  color: #fff;
  font-weight: 500;
  &:hover:not(:disabled) { background: var(--nb-blue-medium); }
  &:disabled { background: ${T.raised}; color: ${T.muted}; }
`;
export const SecondaryBtn = styled.button`
  ${ctrl}
  border: 1px solid ${T.lineStrong};
  background: ${T.surface};
  color: ${T.ink};
  &:hover:not(:disabled) { background: ${T.raised}; }
  &:disabled { color: ${T.muted}; }
`;
export const TextBtn = styled.button`
  ${ctrl}
  height: 28px;
  padding: 0 8px;
  border: none;
  background: transparent;
  color: ${(p) => (p.$danger ? T.neg : T.text2)};
  font-size: 13px;
  &:hover:not(:disabled) { background: ${T.raised}; color: ${(p) => (p.$danger ? T.neg : T.ink)}; }
`;

const rise = keyframes`from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; }`;
const fade = keyframes`from { opacity: 0; } to { opacity: 1; }`;
export const SheetBackdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 500;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(17, 24, 39, 0.4);
  animation: ${fade} 200ms ${T.ease};
  @media (min-width: 640px) { align-items: center; padding: 24px; }
`;
export const SheetBox = styled.div`
  position: relative;
  width: 100%;
  max-width: ${(p) => (p.$wide ? 880 : 520)}px;
  max-height: 92vh;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 20px;
  background: ${T.surface};
  border-radius: 16px 16px 0 0;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
  animation: ${rise} 300ms ${T.ease};
  @media (min-width: 640px) { border-radius: 16px; padding: 24px; }
`;
