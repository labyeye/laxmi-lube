import React, { useState, useEffect, useCallback, useMemo } from "react";
import styled from "styled-components";
import axios from "axios";
import { LuCircleCheck, LuCircleDashed, LuCircleX, LuHourglass, LuX } from "react-icons/lu";
import {
  T, inr, pts, plural, shortDate, shortDateTime, monthTitle, periodLabel, REWARD_TYPES, imgUrl,
  MilestoneBar, Status, RewardPhoto, Segmented, Figure, Delta,
  PrimaryBtn, SecondaryBtn, TextBtn, SheetBackdrop, SheetBox,
} from "../components/rewards/RewardsUI";
import Layout from "../components/Layout";
import CountUp from "../components/CountUp";

const API = "https://backend.laxmilube.in/api/gamification";
const auth = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
});
const errMsg = (e) => e.response?.data?.message || e.message || "Something went wrong";
const LAST_SEEN_KEY = "rewardsLastSeen";
const BOARD_SORTS = [["pointsEarned", "Points"], ["collectionValue", "Collection"], ["orderValue", "Orders"], ["improvementPct", "Most improved"]];

const StaffRewards = () => {
  const me = JSON.parse(localStorage.getItem("user") || "{}");
  const myId = String(me.id || me._id || "");
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  const [boardSort, setBoardSort] = useState("pointsEarned");
  const [error, setError] = useState("");
  const [lastSeen] = useState(() => Number(localStorage.getItem(LAST_SEEN_KEY)) || 0);
  const [viewing, setViewing] = useState(null);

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

  const isNew = useCallback((l) => lastSeen > 0 && new Date(l.createdAt).getTime() > lastSeen, [lastSeen]);
  const newPoints = useMemo(() => (data?.ledger || []).filter(isNew).reduce((a, l) => a + l.points, 0), [data, isNew]);

  const ranked = useMemo(
    () => [...board].sort((a, b) => (b[boardSort] ?? -Infinity) - (a[boardSort] ?? -Infinity)),
    [board, boardSort],
  );
  const myRank = ranked.findIndex((r) => r.staffId === myId) + 1;

  const cancel = async (r) => {
    if (!window.confirm("Cancel this request and get your points back?")) return;
    try {
      await axios.post(`${API}/redemptions/${r._id}/cancel`, {}, auth());
      load();
    } catch (e) {
      alert(errMsg(e));
    }
  };

  const header = (
    <Top>
      <div>
        <H1>My rewards</H1>
        <Meta>{monthTitle()}</Meta>
      </div>
    </Top>
  );

  if (error) {
    return (
      <Layout><Page>
        {header}
        <Card><p style={{ margin: "0 0 12px" }}>{error}</p><SecondaryBtn onClick={load}>Try again</SecondaryBtn></Card>
      </Page></Layout>
    );
  }
  if (!data) return <Layout><Page>{header}<Meta>Loading</Meta></Page></Layout>;

  const s = data.settings;
  const canRedeemAtAll = s.enabled && !data.excluded && data.balance >= s.minRedeemPoints;
  const boardValue = (r) => {
    if (boardSort === "pointsEarned") return <Figure>{pts(r.pointsEarned)}</Figure>;
    if (boardSort === "collectionValue") return <Figure>{inr(r.collectionValue)}</Figure>;
    if (boardSort === "orderValue") return <Figure>{inr(r.orderValue)}</Figure>;
    if (r.improvementPct == null) return <Figure style={{ color: T.muted }}>—</Figure>;
    return <Delta $up={r.improvementPct >= 0}>{r.improvementPct >= 0 ? "+" : "−"}{Math.abs(r.improvementPct).toFixed(0)}%</Delta>;
  };

  return (
    <Layout><Page>
      {header}

      {data.excluded && <Notice>You are not part of the rewards programme right now. Please speak to your admin</Notice>}
      {!s.enabled && <Notice>The rewards programme is paused</Notice>}

      <Card as="section" aria-label="Points balance">
        <Hero>
          <div>
            <Label>Points balance</Label>
            <Balance><CountUp>{pts(data.balance)}</CountUp></Balance>
            <Meta>Worth about {inr(data.balance * s.pointValueRupees)}</Meta>
            {newPoints !== 0 && (
              <SinceVisit>
                <Delta $up={newPoints > 0}>{newPoints > 0 ? "+" : "−"}{pts(Math.abs(newPoints))}</Delta> since your last visit
              </SinceVisit>
            )}
          </div>
          <Stats>
            <div><Label>Orders this month</Label><Figure>{inr(data.thisMonth.orderValue)}</Figure></div>
            <div><Label>Collection this month</Label><Figure>{inr(data.thisMonth.collectionValue)}</Figure></div>
            <div><Label>Earned this month</Label><Figure>{pts(data.thisMonth.pointsEarned)}</Figure></div>
            {myRank > 0 && <div><Label>Rank</Label><Figure>{myRank} of {ranked.length}</Figure></div>}
          </Stats>
        </Hero>
        {data.expiring && (
          <Expiry>
            <LuHourglass size={16} strokeWidth={1.5} aria-hidden />
            {plural(data.expiring.points, "point")} expire on {shortDate(data.expiring.on)}. Redeem them before then
          </Expiry>
        )}
      </Card>

      <Rules>
        {plural(s.collectionPointsPer1000, "point")} per ₹1,000 collected{s.collectionsRequireVerification ? " once verified" : ""},{" "}
        {plural(s.orderPointsPer1000, "point")} per ₹1,000 of approved orders, plus bonus points at each target milestone.
        {s.expiryMonths > 0 && ` Points stay valid for ${s.expiryMonths} months.`}
        {s.minRedeemPoints > 0 && ` Redeem from ${plural(s.minRedeemPoints, "point")}.`}
      </Rules>

      <Section>
        <H2>My targets</H2>
        {!data.targets.length && <Card><Meta>No active targets right now</Meta></Card>}
        {data.targets.map((t) => (
          <Card key={t._id}>
            <Row>
              <div>
                <CardTitle>{t.title || (t.metric === "order_value" ? "Order target" : "Collection target")}</CardTitle>
                <Meta>{periodLabel(t.startDate, t.endDate)}</Meta>
              </div>
              <Right>
                <Figure style={{ fontSize: 16, color: T.ink }}>{inr(t.achieved)}</Figure>
                <Meta>of <Figure>{inr(t.targetAmount)}</Figure> · <Figure>{t.percentAchieved.toFixed(0)}%</Figure></Meta>
              </Right>
            </Row>
            <div style={{ margin: "12px 0" }}><MilestoneBar percent={t.percentAchieved} milestones={t.milestones} /></div>
            <Next>
              {t.nextMilestone ? (
                <>
                  <Figure style={{ color: T.ink }}>{inr(t.nextMilestone.remaining)}</Figure> to {t.nextMilestone.label}
                  {t.nextMilestone.dueDate ? ` by ${shortDate(t.nextMilestone.dueDate)}` : ""}, worth{" "}
                  <Figure style={{ color: T.ink }}>+{pts(t.nextMilestone.bonusPoints)}</Figure> points
                </>
              ) : "Every milestone on this target is done"}
            </Next>
            <MsList>
              {t.milestones.map((m) => {
                const Icon = m.reached ? LuCircleCheck : m.missed ? LuCircleX : LuCircleDashed;
                return (
                  <MsRow key={m._id} $state={m.reached ? "done" : m.missed ? "missed" : "open"}>
                    <Icon size={16} strokeWidth={1.5} aria-label={m.reached ? "Reached" : m.missed ? "Missed" : "Open"} />
                    <span className="name">{m.label}</span>
                    <Figure className="amt">{inr(m.amount)}{m.dueDate ? ` by ${shortDate(m.dueDate)}` : ""}</Figure>
                    <Figure className="bonus">+{pts(m.bonusPoints)}</Figure>
                  </MsRow>
                );
              })}
            </MsList>
          </Card>
        ))}
      </Section>

      <Section>
        <Row style={{ marginBottom: 12, alignItems: "center" }}>
          <H2 style={{ margin: 0 }}>Leaderboard</H2>
          <Segmented value={boardSort} onChange={setBoardSort} options={BOARD_SORTS} label="Rank by" />
        </Row>
        <Card $flush>
          {ranked.map((r, i) => (
            <BoardRow key={r.staffId} $me={r.staffId === myId}>
              <Figure className="rank">{i + 1}</Figure>
              <span>{r.name}{r.staffId === myId && <YouTag>You</YouTag>}</span>
              {boardValue(r)}
            </BoardRow>
          ))}
          {!ranked.length && <Empty>No one on the board yet</Empty>}
        </Card>
      </Section>

      <Section>
        <H2>Rewards</H2>
        <RewardGrid>
          {data.rewards.map((r) => {
            const short = Math.max(0, r.pointsCost - data.balance);
            const out = r.stock !== null && r.stock <= 0;
            return (
              <RewardCard key={r._id} type="button" onClick={() => setViewing(r)} aria-label={`${r.name}, ${pts(r.pointsCost)} points`}>
                <RewardPhoto src={r.images?.[0]} alt={r.name} />
                <RewardBody>
                  <CardTitle as="span">{r.name}</CardTitle>
                  {r.description && <Meta>{r.description}</Meta>}
                  <Figure className="cost">{plural(r.pointsCost, "point")}</Figure>
                  {out ? <Meta>Out of stock</Meta>
                    : short > 0 ? (
                      <>
                        <MilestoneBar compact percent={(Math.max(0, data.balance) / r.pointsCost) * 100} />
                        <Meta>{plural(short, "point")} to go</Meta>
                      </>
                    ) : <Ready>You can redeem this</Ready>}
                </RewardBody>
              </RewardCard>
            );
          })}
        </RewardGrid>
        {!data.rewards.length && <Card><Meta>No rewards added yet</Meta></Card>}
      </Section>

      {data.redemptions.length > 0 && (
        <Section>
          <H2>My requests</H2>
          <Card $flush>
            {data.redemptions.map((r) => (
              <ReqRow key={r._id}>
                <RewardPhoto src={r.rewardImage} size={40} />
                <div>
                  <div>{r.rewardName}</div>
                  <Meta>
                    {shortDate(r.createdAt)} · <Figure>{plural(r.pointsCost, "point")}</Figure>
                    {r.adminNote && <> · {r.adminNote}</>}
                  </Meta>
                </div>
                <ReqEnd>
                  <Status s={r.status} />
                  {r.status === "Pending" && <TextBtn $danger onClick={() => cancel(r)}>Cancel</TextBtn>}
                </ReqEnd>
              </ReqRow>
            ))}
          </Card>
        </Section>
      )}

      <Section>
        <H2>Points history</H2>
        <Card $flush>
          {data.ledger.map((l) => (
            <HistRow key={l._id}>
              <Figure className="when">
                {isNew(l) && <NewDot title="New since your last visit" />}
                {shortDateTime(l.createdAt)}
              </Figure>
              <span>{l.description}</span>
              <Delta $up={l.points >= 0}>{l.points > 0 ? "+" : l.points < 0 ? "−" : ""}{pts(Math.abs(l.points))}</Delta>
            </HistRow>
          ))}
          {!data.ledger.length && <Empty>No points yet. Approved orders and verified collections show up here</Empty>}
        </Card>
      </Section>

      {viewing && (
        <RewardSheet
          reward={viewing}
          balance={data.balance}
          canRedeemAtAll={canRedeemAtAll}
          minRedeem={s.minRedeemPoints}
          onClose={() => setViewing(null)}
          onRedeemed={load}
        />
      )}
    </Page></Layout>
  );
};

// Details sheet: all photos, details, terms, and redeeming with an optional note.
const RewardSheet = ({ reward: r, balance, canRedeemAtAll, minRedeem, onClose, onRedeemed }) => {
  const [idx, setIdx] = useState(0);
  const [note, setNote] = useState("");
  const [state, setState] = useState({ busy: false, done: false, error: "" });
  const imgs = r.images || [];
  const short = Math.max(0, r.pointsCost - balance);
  const out = r.stock !== null && r.stock <= 0;

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const redeem = async () => {
    setState({ busy: true, done: false, error: "" });
    try {
      await axios.post(`${API}/redemptions`, { rewardId: r._id, note }, auth());
      setState({ busy: false, done: true, error: "" });
      onRedeemed();
    } catch (e) {
      setState({ busy: false, done: false, error: errMsg(e) });
    }
  };

  const blocked = out ? "Out of stock"
    : short > 0 ? `${plural(short, "point")} to go`
    : !canRedeemAtAll ? (balance < minRedeem ? `Redeem from ${plural(minRedeem, "point")}` : "Not available right now")
    : null;

  return (
    <SheetBackdrop onClick={onClose}>
      <SheetBox role="dialog" aria-modal="true" aria-label={r.name} onClick={(e) => e.stopPropagation()}>
        <CloseBtn type="button" onClick={onClose} aria-label="Close"><LuX size={16} strokeWidth={1.5} /></CloseBtn>
        {imgs.length > 0 ? (
          <>
            <BigPhoto src={imgUrl(imgs[idx] || imgs[0])} alt={r.name} />
            {imgs.length > 1 && (
              <Thumbs>
                {imgs.map((p, i) => (
                  <ThumbBtn key={p} type="button" $on={i === idx} onClick={() => setIdx(i)} aria-label={`Photo ${i + 1}`}>
                    <img src={imgUrl(p)} alt="" />
                  </ThumbBtn>
                ))}
              </Thumbs>
            )}
          </>
        ) : <RewardPhoto ratio="16 / 9" />}

        <SheetTitle>{r.name}</SheetTitle>
        <Meta>
          {REWARD_TYPES[r.type]}{r.type === "cash" ? ` · ${inr(r.cashValue)}` : ""}{r.stock != null ? ` · ${r.stock} left` : ""}
        </Meta>
        <Figure style={{ display: "block", margin: "12px 0", fontSize: 20, lineHeight: "28px", color: T.ink }}>{plural(r.pointsCost, "point")}</Figure>
        {r.description && <Para>{r.description}</Para>}
        {r.details && <><SubH>Details</SubH><Para $pre>{r.details}</Para></>}
        {r.terms && <><SubH>Terms</SubH><Para $pre $muted>{r.terms}</Para></>}

        {state.done ? (
          <Result>
            <LuCircleCheck size={16} strokeWidth={1.5} aria-hidden />
            <span>Request sent. {plural(r.pointsCost, "point")} are on hold until your admin approves it</span>
            <SecondaryBtn type="button" onClick={onClose}>Done</SecondaryBtn>
          </Result>
        ) : (
          <RedeemBox>
            {!blocked && (
              <>
                <SubH as="label" htmlFor="redeem-note">Note for your admin (optional)</SubH>
                <NoteInput id="redeem-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Size, colour or when you need it" />
              </>
            )}
            {state.error && <ErrorText role="alert">{state.error}</ErrorText>}
            <PrimaryBtn type="button" style={{ width: "100%", height: 44 }} disabled={!!blocked || state.busy} onClick={redeem}>
              {blocked || (state.busy ? "Sending request" : `Redeem for ${plural(r.pointsCost, "point")}`)}
            </PrimaryBtn>
          </RedeemBox>
        )}
      </SheetBox>
    </SheetBackdrop>
  );
};

// ── Styles ─────────────────────────────────────────────────────────────────
const Page = styled.div`
  max-width: 880px;
  margin: 0 auto;
  padding: 24px 16px 64px;
  box-sizing: border-box;
  color: ${T.ink};
  font-size: 14px;
  line-height: 20px;
`;
const Top = styled.header`display: flex; align-items: center; gap: 16px; margin-bottom: 24px;`;
const H1 = styled.h1`margin: 0; font-size: 24px; line-height: 32px; font-weight: 500;`;
const H2 = styled.h2`margin: 0 0 12px; font-size: 16px; line-height: 24px; font-weight: 500;`;
const Meta = styled.div`color: ${T.muted}; font-size: 13px; line-height: 20px;`;
const Label = styled.div`color: ${T.text2}; font-size: 13px; line-height: 20px;`;
const Notice = styled.div`margin-bottom: 16px; padding: 12px 16px; border-radius: 8px; background: ${T.raised}; color: ${T.text2};`;
const Card = styled.div`
  background: ${T.surface};
  border-radius: 12px;
  box-shadow: inset 0 0 0 1px ${T.line}, 0 1px 2px rgba(0, 0, 0, 0.04);
  padding: ${(p) => (p.$flush ? "4px 0" : "20px")};
  & + & { margin-top: 12px; }

  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;
const Hero = styled.div`display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap;
`;
const Balance = styled(Figure)`display: block; margin: 4px 0; font-size: 40px; line-height: 44px; font-weight: 500; color: ${T.ink};`;
const SinceVisit = styled.div`margin-top: 8px; color: ${T.text2}; font-size: 13px;`;
const Stats = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(140px, auto));
  gap: 16px 32px;
  align-content: start;
  ${Figure} { font-size: 16px; line-height: 24px; color: ${T.ink}; }
`;
const Expiry = styled.div`
  display: flex; align-items: center; gap: 8px;
  margin-top: 16px; padding-top: 16px; border-top: 1px solid ${T.line};
  color: ${T.warn}; font-size: 13px;
`;
const Rules = styled.p`margin: 12px 4px 0; color: ${T.muted}; font-size: 13px; line-height: 20px;`;
const Section = styled.section`margin-top: 32px;`;
const Row = styled.div`display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap;`;
const Right = styled.div`text-align: right;`;
const CardTitle = styled.div`font-size: 15px; line-height: 20px; font-weight: 500; color: ${T.ink};`;
const Next = styled.div`color: ${T.text2}; font-size: 13px;`;
const MsList = styled.div`margin-top: 12px; border-top: 1px solid ${T.line}; padding-top: 4px;`;
const MsRow = styled.div`
  display: grid;
  grid-template-columns: 16px 1fr auto 56px;
  gap: 8px;
  align-items: center;
  min-height: 32px;
  color: ${(p) => (p.$state === "missed" ? T.muted : T.ink)};
  svg { color: ${(p) => (p.$state === "done" ? T.pos : T.muted)}; }
  .amt { color: ${T.muted}; font-size: 13px; }
  .bonus { text-align: right; color: ${(p) => (p.$state === "done" ? T.ink : T.muted)}; }
  ${(p) => p.$state === "missed" && ".name { text-decoration: line-through; text-decoration-color: rgba(31,41,55,0.3); }"}
  @media (max-width: 480px) { grid-template-columns: 16px 1fr 48px; .amt { display: none; } }
`;
const BoardRow = styled.div`
  display: grid;
  grid-template-columns: 32px 1fr auto;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 20px;
  background: ${(p) => (p.$me ? T.raised : "transparent")};
  .rank { color: ${T.muted}; }
  & + & { border-top: 1px solid ${T.line}; }
`;
const YouTag = styled.span`margin-left: 8px; color: ${T.accent}; font-size: 12px;`;
const Empty = styled.div`padding: 16px 20px; color: ${T.muted};`;
const RewardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
  @media (max-width: 480px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
`;
const RewardCard = styled.button`
  display: flex; flex-direction: column; gap: 12px;
  padding: 8px; border: none; border-radius: 12px; text-align: left; font: inherit; color: inherit; cursor: pointer;
  background: ${T.surface};
  box-shadow: inset 0 0 0 1px ${T.line}, 0 1px 2px rgba(0, 0, 0, 0.04);
  transition: box-shadow 150ms ${T.ease};
  &:hover { box-shadow: inset 0 0 0 1px ${T.lineStrong}, 0 1px 2px rgba(0, 0, 0, 0.06); }
  &:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 2px; }
  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;
const RewardBody = styled.div`
  display: flex; flex-direction: column; gap: 4px; padding: 0 4px 4px;
  .cost { margin-top: 4px; font-size: 15px; color: ${T.ink}; }
`;
const Ready = styled.div`color: ${T.accent}; font-size: 13px;`;
const ReqRow = styled.div`
  display: grid; grid-template-columns: 40px 1fr auto; align-items: center; gap: 12px;
  padding: 12px 20px;
  & + & { border-top: 1px solid ${T.line}; }
`;
const ReqEnd = styled.div`display: flex; align-items: center; gap: 4px;`;
const HistRow = styled.div`
  display: grid; grid-template-columns: 120px 1fr auto; align-items: center; gap: 12px;
  min-height: 44px; padding: 8px 20px; box-sizing: border-box;
  .when { position: relative; color: ${T.muted}; font-size: 12px; white-space: nowrap; }
  & + & { border-top: 1px solid ${T.line}; }
  @media (max-width: 480px) { grid-template-columns: 1fr auto; .when { grid-column: 1 / -1; } }
`;
const NewDot = styled.span`
  position: absolute; left: -12px; top: 50%; width: 6px; height: 6px; margin-top: -3px;
  border-radius: 50%; background: ${T.accent};
`;
const CloseBtn = styled.button`
  position: absolute; top: 12px; right: 12px; z-index: 1;
  width: 32px; height: 32px; border-radius: 8px; border: none; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255, 255, 255, 0.92); color: ${T.ink};
  box-shadow: inset 0 0 0 1px ${T.line};
  &:hover { background: ${T.raised}; }
`;
const BigPhoto = styled.img`
  display: block; width: 100%; max-height: 360px; object-fit: contain;
  border-radius: 12px; background: ${T.raised};
`;
const Thumbs = styled.div`display: flex; gap: 8px; margin-top: 8px; overflow-x: auto;`;
const ThumbBtn = styled.button`
  flex: none; width: 56px; height: 56px; padding: 0; border-radius: 8px; overflow: hidden; cursor: pointer; background: ${T.raised};
  border: 1.5px solid ${(p) => (p.$on ? T.accent : "transparent")};
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
const SheetTitle = styled.h3`margin: 16px 0 4px; font-size: 18px; line-height: 24px; font-weight: 500;`;
const SubH = styled.h4`display: block; margin: 16px 0 4px; font-size: 13px; line-height: 20px; font-weight: 500; color: ${T.text2};`;
const Para = styled.p`
  margin: 0; white-space: ${(p) => (p.$pre ? "pre-wrap" : "normal")};
  color: ${(p) => (p.$muted ? T.muted : T.ink)}; font-size: ${(p) => (p.$muted ? 13 : 14)}px;
`;
const RedeemBox = styled.div`margin-top: 20px; display: flex; flex-direction: column; gap: 8px; ${SubH} { margin: 0; }`;
const NoteInput = styled.textarea`
  padding: 8px 12px; border-radius: 8px; border: 1px solid ${T.lineStrong}; font: inherit; font-size: 14px; resize: vertical; color: ${T.ink};
  &:focus { outline: 2px solid ${T.accent}; outline-offset: 0; border-color: transparent; }
`;
const ErrorText = styled.div`color: ${T.neg}; font-size: 13px;`;
const Result = styled.div`
  margin-top: 20px; padding: 12px; border-radius: 8px; background: ${T.raised};
  display: grid; grid-template-columns: 16px 1fr auto; gap: 8px; align-items: center;
  svg { color: ${T.pos}; }
`;

export default StaffRewards;
