import React, { useState, useEffect, useCallback, useMemo } from "react";
import styled from "styled-components";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { fmtDate, fmtDateTime } from "../utils/dateFormat";
import { Progress, imgUrl, REWARD_TYPES } from "./GamificationAdmin";

const API = "https://backend.laxmilube.in/api/gamification";
const auth = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
});
const inr = (n) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
const pts = (n) => Math.round(n || 0).toLocaleString("en-IN");
const errMsg = (e) => e.response?.data?.message || e.message || "Something went wrong";
const LAST_SEEN_KEY = "rewardsLastSeen";

const StaffRewards = () => {
  const navigate = useNavigate();
  const me = JSON.parse(localStorage.getItem("user") || "{}");
  const myId = String(me.id || me._id || "");
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  const [boardSort, setBoardSort] = useState("pointsEarned");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null); // reward shown in the details sheet
  const [photoIdx, setPhotoIdx] = useState(0);
  const [lastSeen] = useState(() => Number(localStorage.getItem(LAST_SEEN_KEY)) || 0);

  const load = useCallback(async () => {
    try {
      const [m, l] = await Promise.all([
        axios.get(`${API}/me`, auth()),
        axios.get(`${API}/leaderboard`, auth()),
      ]);
      setData(m.data);
      setBoard(l.data);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    load();
    return () => localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
  }, [load]);

  const newEntries = useMemo(
    () => (data?.ledger || []).filter((l) => new Date(l.createdAt).getTime() > lastSeen),
    [data, lastSeen],
  );
  const newPoints = newEntries.reduce((a, l) => a + l.points, 0);

  const ranked = useMemo(
    () => [...board].sort((a, b) => (b[boardSort] ?? -Infinity) - (a[boardSort] ?? -Infinity)),
    [board, boardSort],
  );
  const myRank = ranked.findIndex((r) => r.staffId === myId) + 1;

  const redeem = async (reward) => {
    const note = window.prompt(`Redeem "${reward.name}" for ${pts(reward.pointsCost)} points?\nAdd a note for the admin (optional):`, "");
    if (note === null) return;
    setBusy(true);
    try {
      await axios.post(`${API}/redemptions`, { rewardId: reward._id, note }, auth());
      alert("Request sent. Your points are held until the admin approves it.");
      setViewing(null);
      load();
    } catch (e) {
      alert(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (r) => {
    if (!window.confirm("Cancel this request and get your points back?")) return;
    try {
      await axios.post(`${API}/redemptions/${r._id}/cancel`, {}, auth());
      load();
    } catch (e) {
      alert(errMsg(e));
    }
  };

  if (error) {
    return (
      <Page>
        <Top><Back onClick={() => navigate("/staff")}>← Dashboard</Back></Top>
        <Box>{error} <Btn onClick={load}>Retry</Btn></Box>
      </Page>
    );
  }
  if (!data) return <Page><Muted>Loading your rewards…</Muted></Page>;

  const s = data.settings;
  const canRedeemAtAll = s.enabled && !data.excluded && data.balance >= s.minRedeemPoints;

  return (
    <Page>
      <Top>
        <Back onClick={() => navigate("/staff")}>← Dashboard</Back>
        <h1>My Rewards</h1>
      </Top>

      {data.excluded && <Banner>You are not part of the rewards programme right now. Please speak to your admin.</Banner>}
      {!s.enabled && <Banner>The rewards programme is paused.</Banner>}
      {newPoints !== 0 && lastSeen > 0 && (
        <Banner $good={newPoints > 0}>
          {newPoints > 0 ? `🎉 You earned ${pts(newPoints)} points since your last visit!` : `${pts(newPoints)} points since your last visit — see history below.`}
        </Banner>
      )}

      <Hero>
        <div>
          <HeroLabel>Points balance</HeroLabel>
          <HeroValue>{pts(data.balance)}</HeroValue>
          <Muted>Worth about {inr(data.balance * s.pointValueRupees)}</Muted>
          {data.expiring && (
            <Warn>{pts(data.expiring.points)} points expire on {fmtDate(data.expiring.on)} — redeem them before then.</Warn>
          )}
        </div>
        <HeroStats>
          <Stat><span>This month's orders</span><b>{inr(data.thisMonth.orderValue)}</b></Stat>
          <Stat><span>This month's collection</span><b>{inr(data.thisMonth.collectionValue)}</b></Stat>
          <Stat><span>Points earned this month</span><b>{pts(data.thisMonth.pointsEarned)}</b></Stat>
          {myRank > 0 && <Stat><span>Your rank</span><b>#{myRank} of {ranked.length}</b></Stat>}
        </HeroStats>
      </Hero>

      <Rules>
        <b>How you earn:</b> {pts(s.collectionPointsPer1000)} points per ₹1,000 collected
        {s.collectionsRequireVerification && " (after it is verified)"} · {pts(s.orderPointsPer1000)} points per ₹1,000 of approved orders · plus bonus points for target milestones.
        {s.expiryMonths > 0 && ` Points are valid for ${s.expiryMonths} months.`}
        {s.minRedeemPoints > 0 && ` You can redeem once you have ${pts(s.minRedeemPoints)} points.`}
      </Rules>

      <Section>
        <H2>My targets</H2>
        {!data.targets.length && <Muted>No active targets right now.</Muted>}
        {data.targets.map((t) => (
          <Box key={t._id}>
            <RowBetween>
              <div>
                <b>{t.title || (t.metric === "order_value" ? "Order target" : "Collection target")}</b>
                <div><Muted>{fmtDate(t.startDate)} – {fmtDate(t.endDate)}</Muted></div>
              </div>
              <div style={{ textAlign: "right" }}>
                <b>{inr(t.achieved)}</b> <Muted>of {inr(t.targetAmount)}</Muted>
              </div>
            </RowBetween>
            <div style={{ margin: "10px 0" }}><Progress value={t.percentAchieved} /></div>
            {t.nextMilestone ? (
              <Next>
                <b>{inr(t.nextMilestone.remaining)}</b> more to unlock <b>{pts(t.nextMilestone.bonusPoints)} points</b> ({t.nextMilestone.label}
                {t.nextMilestone.dueDate ? `, by ${fmtDate(t.nextMilestone.dueDate)}` : ""})
              </Next>
            ) : (
              <Next $done>All milestones done. Great work!</Next>
            )}
            <Milestones>
              {t.milestones.map((m) => (
                <Ms key={m._id} $state={m.reached ? "done" : m.missed ? "missed" : "open"}>
                  <span>{m.reached ? "✓" : m.missed ? "✗" : "○"} {m.label}</span>
                  <span>{inr(m.amount)}{m.dueDate ? ` by ${fmtDate(m.dueDate)}` : ""}</span>
                  <b>+{pts(m.bonusPoints)}</b>
                </Ms>
              ))}
            </Milestones>
          </Box>
        ))}
      </Section>

      <Section>
        <RowBetween>
          <H2>Leaderboard — this month</H2>
          <select value={boardSort} onChange={(e) => setBoardSort(e.target.value)}>
            <option value="pointsEarned">Points</option>
            <option value="collectionValue">Collection</option>
            <option value="orderValue">Orders</option>
            <option value="improvementPct">Most improved</option>
          </select>
        </RowBetween>
        <Box>
          {ranked.map((r, i) => (
            <BoardRow key={r.staffId} $me={r.staffId === myId}>
              <span>{i < 3 ? ["🥇", "🥈", "🥉"][i] : `#${i + 1}`}</span>
              <span>{r.name}{r.staffId === myId && " (you)"}</span>
              <b>
                {boardSort === "pointsEarned" && `${pts(r.pointsEarned)} pts`}
                {boardSort === "collectionValue" && inr(r.collectionValue)}
                {boardSort === "orderValue" && inr(r.orderValue)}
                {boardSort === "improvementPct" && (r.improvementPct == null ? "—" : `${r.improvementPct >= 0 ? "+" : ""}${r.improvementPct.toFixed(0)}%`)}
              </b>
            </BoardRow>
          ))}
        </Box>
      </Section>

      <Section>
        <H2>Rewards you can get</H2>
        <RewardGrid>
          {data.rewards.map((r) => {
            const short = Math.max(0, r.pointsCost - data.balance);
            const out = r.stock !== null && r.stock <= 0;
            return (
              <RewardCard key={r._id}>
                <CoverBtn type="button" onClick={() => { setViewing(r); setPhotoIdx(0); }} aria-label={`View ${r.name}`}>
                  {r.images?.[0] ? <img src={imgUrl(r.images[0])} alt={r.name} loading="lazy" /> : <NoPhoto>{REWARD_TYPES[r.type] || "Reward"}</NoPhoto>}
                  {r.images?.length > 1 && <PhotoCount>{r.images.length} photos</PhotoCount>}
                </CoverBtn>
                <b>{r.name}</b>
                {r.description && <Muted>{r.description}</Muted>}
                <DetailsLink type="button" onClick={() => { setViewing(r); setPhotoIdx(0); }}>View details</DetailsLink>
                <Cost>{pts(r.pointsCost)} pts</Cost>
                <Progress value={Math.min(100, (Math.max(0, data.balance) / r.pointsCost) * 100)} />
                <Btn disabled={busy || short > 0 || out || !canRedeemAtAll} onClick={() => redeem(r)}>
                  {out ? "Out of stock" : short > 0 ? `${pts(short)} more points` : !canRedeemAtAll ? "Not available" : "Redeem"}
                </Btn>
              </RewardCard>
            );
          })}
          {!data.rewards.length && <Muted>No rewards added yet.</Muted>}
        </RewardGrid>
      </Section>

      {data.redemptions.length > 0 && (
        <Section>
          <H2>My requests</H2>
          <Box>
            {data.redemptions.map((r) => (
              <BoardRow key={r._id}>
                <span>{fmtDate(r.createdAt)}</span>
                <span>
                  {r.rewardImage && <HistImg src={imgUrl(r.rewardImage)} alt="" />}
                  {r.rewardName} · {pts(r.pointsCost)} pts
                  {r.adminNote && <><br /><Muted>Admin: {r.adminNote}</Muted></>}
                </span>
                <span>
                  <Status $s={r.status}>{r.status}</Status>
                  {r.status === "Pending" && <LinkBtn onClick={() => cancel(r)}>Cancel</LinkBtn>}
                </span>
              </BoardRow>
            ))}
          </Box>
        </Section>
      )}

      <Section>
        <H2>Points history</H2>
        <Box>
          {data.ledger.map((l) => (
            <BoardRow key={l._id} $new={new Date(l.createdAt).getTime() > lastSeen && lastSeen > 0}>
              <span>{fmtDateTime(l.createdAt)}</span>
              <span>{l.description}</span>
              <Pts $up={l.points >= 0}>{l.points > 0 ? "+" : ""}{pts(l.points)}</Pts>
            </BoardRow>
          ))}
          {!data.ledger.length && <Muted>No points yet. Approved orders and verified collections will show up here.</Muted>}
        </Box>
      </Section>
      {viewing && (() => {
        const r = viewing;
        const imgs = r.images || [];
        const short = Math.max(0, r.pointsCost - data.balance);
        const out = r.stock !== null && r.stock <= 0;
        return (
          <Backdrop onClick={() => setViewing(null)}>
            <Sheet onClick={(e) => e.stopPropagation()}>
              <SheetClose type="button" onClick={() => setViewing(null)}>✕</SheetClose>
              {imgs.length > 0 && (
                <>
                  <BigPhoto src={imgUrl(imgs[photoIdx] || imgs[0])} alt={r.name} />
                  {imgs.length > 1 && (
                    <ThumbRow>
                      {imgs.map((p, i) => (
                        <ThumbBtn key={p} type="button" $on={i === photoIdx} onClick={() => setPhotoIdx(i)}>
                          <img src={imgUrl(p)} alt="" />
                        </ThumbBtn>
                      ))}
                    </ThumbRow>
                  )}
                </>
              )}
              <h3 style={{ margin: "12px 0 4px" }}>{r.name}</h3>
              <Muted>{REWARD_TYPES[r.type]}{r.type === "cash" ? ` · ${inr(r.cashValue)}` : ""}{r.stock != null ? ` · ${r.stock} left` : ""}</Muted>
              <Cost style={{ margin: "8px 0" }}>{pts(r.pointsCost)} pts</Cost>
              {r.description && <p style={{ margin: "6px 0" }}>{r.description}</p>}
              {r.details && <><SheetH>Details</SheetH><Pre>{r.details}</Pre></>}
              {r.terms && <><SheetH>Terms & conditions</SheetH><Pre $small>{r.terms}</Pre></>}
              <Btn style={{ width: "100%", marginTop: 14 }} disabled={busy || short > 0 || out || !canRedeemAtAll} onClick={() => redeem(r)}>
                {out ? "Out of stock" : short > 0 ? `You need ${pts(short)} more points` : !canRedeemAtAll ? "Not available" : `Redeem for ${pts(r.pointsCost)} points`}
              </Btn>
            </Sheet>
          </Backdrop>
        );
      })()}
    </Page>
  );
};

const Page = styled.div`max-width: 900px; margin: 0 auto; padding: 16px; color: var(--nb-ink); background: var(--nb-white); min-height: 100vh;`;
const Top = styled.div`display: flex; align-items: center; gap: 12px; h1 { margin: 0; font-size: 1.4rem; }`;
const Back = styled.button`background: #fff; border: 1px solid var(--nb-border); border-radius: 8px; padding: 6px 12px; cursor: pointer;`;
const Banner = styled.div`margin-top: 12px; padding: 10px 14px; border-radius: 10px; background: ${(p) => (p.$good ? "#dcfce7" : "#fef3c7")}; color: ${(p) => (p.$good ? "#166534" : "#92400e")}; font-weight: 600;`;
const Hero = styled.div`margin-top: 16px; background: var(--nb-cream); border: 1px solid var(--nb-border); border-radius: 14px; padding: 18px; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap;`;
const HeroLabel = styled.div`color: var(--nb-text-secondary); font-size: 0.9rem;`;
const HeroValue = styled.div`font-size: 2.6rem; font-weight: 800; color: var(--nb-blue); font-variant-numeric: tabular-nums;`;
const HeroStats = styled.div`display: grid; grid-template-columns: repeat(2, minmax(140px, 1fr)); gap: 10px 20px;`;
const Stat = styled.div`display: flex; flex-direction: column; span { color: var(--nb-text-secondary); font-size: 0.8rem; } b { font-size: 1.1rem; font-variant-numeric: tabular-nums; }`;
const Warn = styled.div`margin-top: 8px; color: #b45309; font-size: 0.85rem; font-weight: 600;`;
const Rules = styled.p`font-size: 0.85rem; color: var(--nb-text-secondary); margin: 12px 2px;`;
const Section = styled.section`margin-top: 22px;`;
const H2 = styled.h2`font-size: 1.1rem; margin: 0 0 10px;`;
const Box = styled.div`background: var(--nb-cream); border: 1px solid var(--nb-border); border-radius: 12px; padding: 14px; margin-bottom: 12px;`;
const RowBetween = styled.div`display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;`;
const Next = styled.div`font-size: 0.9rem; padding: 8px 10px; border-radius: 8px; background: ${(p) => (p.$done ? "#dcfce7" : "var(--nb-muted)")};`;
const Milestones = styled.div`margin-top: 10px; display: flex; flex-direction: column; gap: 4px;`;
const Ms = styled.div`
  display: grid; grid-template-columns: 1fr auto 70px; gap: 8px; font-size: 0.85rem; padding: 4px 0;
  color: ${(p) => (p.$state === "done" ? "#166534" : p.$state === "missed" ? "#9ca3af" : "var(--nb-ink)")};
  b { text-align: right; }
`;
const BoardRow = styled.div`
  display: grid; grid-template-columns: 110px 1fr auto; gap: 10px; align-items: center; padding: 8px 6px;
  border-bottom: 1px solid var(--nb-border); font-size: 0.9rem;
  background: ${(p) => (p.$me ? "var(--nb-blue-light)" : p.$new ? "#f0fdf4" : "transparent")};
  &:last-child { border-bottom: none; }
  @media (max-width: 520px) { grid-template-columns: 70px 1fr auto; font-size: 0.82rem; }
`;
const RewardGrid = styled.div`display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px;`;
const RewardCard = styled.div`background: var(--nb-cream); border: 1px solid var(--nb-border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px;`;
const Cost = styled.div`font-size: 1.2rem; font-weight: 700; color: var(--nb-blue);`;
const Btn = styled.button`
  background: var(--nb-blue); color: #fff; border: none; border-radius: 8px; padding: 8px 12px; font-weight: 600; cursor: pointer;
  &:disabled { background: var(--nb-muted); color: var(--nb-text-secondary); cursor: not-allowed; }
`;
const LinkBtn = styled.button`background: none; border: none; color: #b91c1c; cursor: pointer; margin-left: 8px; font-size: 0.8rem;`;
const Status = styled.span`
  border-radius: 12px; padding: 2px 8px; font-size: 0.78rem; font-weight: 600;
  background: ${(p) => ({ Pending: "#fef3c7", Approved: "#dbeafe", Fulfilled: "#dcfce7", Rejected: "#fee2e2" }[p.$s] || "var(--nb-muted)")};
`;
const Pts = styled.b`color: ${(p) => (p.$up ? "#15803d" : "#b91c1c")}; font-variant-numeric: tabular-nums;`;
const CoverBtn = styled.button`
  position: relative; padding: 0; border: none; background: var(--nb-muted); border-radius: 10px; overflow: hidden; aspect-ratio: 4 / 3; cursor: pointer;
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
const NoPhoto = styled.div`width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--nb-text-secondary); font-size: 0.85rem;`;
const PhotoCount = styled.span`position: absolute; right: 6px; bottom: 6px; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 0.7rem; padding: 2px 6px; border-radius: 4px;`;
const DetailsLink = styled.button`background: none; border: none; padding: 0; color: var(--nb-blue); font-size: 0.82rem; text-align: left; cursor: pointer;`;
const Backdrop = styled.div`position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); display: flex; align-items: flex-end; justify-content: center; z-index: 500; @media (min-width: 640px) { align-items: center; padding: 16px; }`;
const Sheet = styled.div`
  position: relative; background: #fff; width: 100%; max-width: 520px; max-height: 92vh; overflow-y: auto; padding: 16px;
  border-radius: 16px 16px 0 0; box-sizing: border-box; @media (min-width: 640px) { border-radius: 16px; }
`;
const SheetClose = styled.button`position: absolute; top: 10px; right: 10px; z-index: 1; width: 34px; height: 34px; border-radius: 50%; border: none; background: rgba(255, 255, 255, 0.9); box-shadow: var(--nb-shadow-sm); cursor: pointer; font-size: 1rem;`;
const BigPhoto = styled.img`width: 100%; max-height: 360px; object-fit: contain; background: var(--nb-muted); border-radius: 12px; display: block;`;
const ThumbRow = styled.div`display: flex; gap: 6px; margin-top: 8px; overflow-x: auto;`;
const ThumbBtn = styled.button`
  flex: 0 0 auto; width: 56px; height: 56px; padding: 0; border-radius: 8px; overflow: hidden; cursor: pointer;
  border: 2px solid ${(p) => (p.$on ? "var(--nb-blue)" : "transparent")};
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
const SheetH = styled.h4`margin: 14px 0 4px; font-size: 0.9rem;`;
const Pre = styled.p`white-space: pre-wrap; margin: 0; font-size: ${(p) => (p.$small ? "0.82rem" : "0.9rem")}; color: ${(p) => (p.$small ? "var(--nb-text-secondary)" : "var(--nb-ink)")};`;
const HistImg = styled.img`width: 32px; height: 32px; object-fit: cover; border-radius: 6px; vertical-align: middle; margin-right: 6px;`;
const Muted = styled.span`color: var(--nb-text-secondary); font-size: 0.85rem; display: block;`;

export default StaffRewards;
