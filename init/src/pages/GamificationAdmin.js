import React, { useState, useEffect, useCallback, useMemo } from "react";
import styled from "styled-components";
import axios from "axios";
import { LuPlus, LuRefreshCw, LuImagePlus, LuTrendingUp, LuTrendingDown, LuX, LuStar } from "react-icons/lu";
import Layout from "../components/Layout";
import {
  T, inr, pts, shortDateTime, periodLabel, REWARD_TYPES, imgUrl,
  MilestoneBar, Status, RewardPhoto, Figure, Delta,
  PrimaryBtn, SecondaryBtn, TextBtn, SheetBackdrop, SheetBox,
} from "../components/rewards/RewardsUI";
import CountUp from "../components/CountUp";

const API = "https://backend.laxmilube.in/api/gamification";
const auth = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
});
const errMsg = (e) => e.response?.data?.message || e.message || "Something went wrong";
const toInput = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const METRIC = { order_value: "Order value", collection_value: "Collection value" };
const METRIC_SHORT = { order_value: "Orders", collection_value: "Collection" };
const ICON = { size: 16, strokeWidth: 1.5, "aria-hidden": true };

const TABS = [
  ["overview", "Leaderboard"],
  ["targets", "Targets"],
  ["rewards", "Rewards catalog"],
  ["redemptions", "Redemptions"],
  ["settings", "Points rules"],
];

const GamificationAdmin = () => {
  const [tab, setTab] = useState("overview");
  const [staff, setStaff] = useState([]);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    axios
      .get("https://backend.laxmilube.in/api/users", auth())
      .then((r) => setStaff(r.data.filter((u) => u.role === "staff")))
      .catch(() => {});
  }, []);

  return (
    <Layout>
      <Container>
        <Header>
          <Title>Staff rewards</Title>
          <Sub>Points, targets and rewards for your sales staff</Sub>
        </Header>
        <Tabs role="tablist">
          {TABS.map(([k, label]) => (
            <TabBtn key={k} role="tab" aria-selected={tab === k} $active={tab === k} onClick={() => setTab(k)}>
              {label}
              {k === "redemptions" && pending > 0 && <Count aria-label={`${pending} pending`}>{pending}</Count>}
            </TabBtn>
          ))}
        </Tabs>
        {tab === "overview" && <Overview onPending={setPending} />}
        {tab === "targets" && <Targets staff={staff} />}
        {tab === "rewards" && <Rewards />}
        {tab === "redemptions" && <Redemptions onPending={setPending} />}
        {tab === "settings" && <SettingsTab staff={staff} />}
      </Container>
    </Layout>
  );
};

// ═══════════════════════════ OVERVIEW ════════════════════════════════════
const MonthPicker = ({ value, onChange }) => (
  <Input
    type="month"
    aria-label="Month"
    value={`${value.year}-${String(value.month).padStart(2, "0")}`}
    onChange={(e) => {
      const [y, m] = e.target.value.split("-").map(Number);
      if (y && m) onChange({ year: y, month: m });
    }}
    style={{ width: 168 }}
  />
);

const Overview = ({ onPending }) => {
  const now = new Date();
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [data, setData] = useState(null);
  const [sortBy, setSortBy] = useState("pointsEarned");
  const [adjusting, setAdjusting] = useState(null);
  const [ledgerFor, setLedgerFor] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/overview`, { ...auth(), params: period });
      setData(r.data);
      onPending(r.data.totals.pendingRedemptions);
    } catch (e) {
      alert(errMsg(e));
    }
  }, [period, onPending]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    if (!data) return [];
    const list = data.staff.filter((s) => !s.excluded && s.isActive);
    return [...list].sort((a, b) => (b[sortBy] ?? -Infinity) - (a[sortBy] ?? -Infinity));
  }, [data, sortBy]);

  if (!data) return <Muted>Loading</Muted>;
  const t = data.totals;
  return (
    <>
      <Cards>
        <Card>
          <CardLabel>Points outstanding</CardLabel>
          <CardValue><CountUp>{pts(t.outstandingPoints)}</CountUp></CardValue>
          <Muted>Worth {inr(t.liabilityRupees)} at {inr(data.settings.pointValueRupees)} a point</Muted>
        </Card>
        <Card>
          <CardLabel>Issued this month</CardLabel>
          <CardValue><CountUp>{pts(data.month.issued)}</CountUp></CardValue>
          <Muted>Incl. <Figure>{pts(data.month.adjustments)}</Figure> from adjustments</Muted>
        </Card>
        <Card>
          <CardLabel>Redeemed this month</CardLabel>
          <CardValue><CountUp>{pts(data.month.redeemed)}</CountUp></CardValue>
          <Muted><Figure>{pts(data.month.expired)}</Figure> expired</Muted>
        </Card>
        <Card>
          <CardLabel>Cash rewards owed</CardLabel>
          <CardValue><CountUp>{inr(t.approvedCashOwed)}</CountUp></CardValue>
          <Muted>{t.pendingRedemptions ? `${t.pendingRedemptions} request${t.pendingRedemptions === 1 ? "" : "s"} waiting for you` : "No requests waiting"}</Muted>
        </Card>
      </Cards>

      <Panel>
        <PanelHead>
          <PanelTitle>Leaderboard</PanelTitle>
          <Row>
            <MonthPicker value={period} onChange={setPeriod} />
            <Select aria-label="Rank by" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="pointsEarned">Rank by points earned</option>
              <option value="collectionValue">Rank by collection</option>
              <option value="orderValue">Rank by orders</option>
              <option value="improvementPct">Most improved</option>
            </Select>
            <SecondaryBtn onClick={() => axios.post(`${API}/sync`, {}, auth()).then(load).catch((e) => alert(errMsg(e)))}>
              <LuRefreshCw {...ICON} /> Recalculate
            </SecondaryBtn>
          </Row>
        </PanelHead>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th style={{ width: 40 }}>#</Th><Th>Staff</Th><Th $r>Orders</Th><Th $r>Collection</Th>
                <Th $r>Points earned</Th><Th $r>vs last month</Th><Th $r>Balance</Th><Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => (
                <tr key={s.staffId}>
                  <Td><Figure style={{ color: T.muted }}>{i + 1}</Figure></Td>
                  <Td $strong>{s.name}</Td>
                  <Td $r><Figure>{inr(s.orderValue)}</Figure></Td>
                  <Td $r><Figure>{inr(s.collectionValue)}</Figure></Td>
                  <Td $r><Figure>{pts(s.pointsEarned)}</Figure></Td>
                  <Td $r>
                    {s.improvementPct == null ? <Muted>—</Muted> : (
                      <Trend $up={s.improvementPct >= 0}>
                        {s.improvementPct >= 0 ? <LuTrendingUp {...ICON} /> : <LuTrendingDown {...ICON} />}
                        <Delta $up={s.improvementPct >= 0}>{Math.abs(s.improvementPct).toFixed(0)}%</Delta>
                      </Trend>
                    )}
                  </Td>
                  <Td $r $strong><Figure>{pts(s.balance)}</Figure></Td>
                  <Td $r $nowrap>
                    <TextBtn onClick={() => setAdjusting(s)}>Adjust</TextBtn>
                    <TextBtn onClick={() => setLedgerFor(s)}>History</TextBtn>
                  </Td>
                </tr>
              ))}
              {!rows.length && <tr><Td colSpan={8}><Muted>No staff enrolled</Muted></Td></tr>}
            </tbody>
          </Table>
        </TableWrap>
        <Note>vs last month compares this month so far with the same days of last month</Note>
      </Panel>

      {adjusting && <AdjustModal staff={adjusting} onClose={() => setAdjusting(null)} onDone={load} />}
      {ledgerFor && <LedgerModal staff={ledgerFor} onClose={() => setLedgerFor(null)} />}
    </>
  );
};

const AdjustModal = ({ staff, onClose, onDone }) => {
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API}/adjust`, { staffId: staff.staffId, points: Number(points), reason }, auth());
      onDone();
      onClose();
    } catch (err) {
      alert(errMsg(err));
    }
  };
  return (
    <Modal onClose={onClose} title={`Adjust points for ${staff.name}`}>
      <form onSubmit={submit}>
        <Field>
          <Label htmlFor="adj-points">Points, with a minus sign to deduct</Label>
          <Input id="adj-points" type="number" step="1" value={points} onChange={(e) => setPoints(e.target.value)} required />
        </Field>
        <Field>
          <Label htmlFor="adj-reason">Reason, shown to the staff member</Label>
          <Input id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} />
        </Field>
        <Muted>Current balance <Figure style={{ color: T.ink }}>{pts(staff.balance)}</Figure></Muted>
        <Actions><SecondaryBtn type="button" onClick={onClose}>Cancel</SecondaryBtn><PrimaryBtn type="submit">Save adjustment</PrimaryBtn></Actions>
      </form>
    </Modal>
  );
};

const LedgerModal = ({ staff, onClose }) => {
  const [data, setData] = useState(null);
  useEffect(() => {
    axios.get(`${API}/staff/${staff.staffId}/ledger`, auth()).then((r) => setData(r.data)).catch((e) => alert(errMsg(e)));
  }, [staff.staffId]);
  return (
    <Modal onClose={onClose} title={`Points history for ${staff.name}`} wide>
      {!data ? <Muted>Loading</Muted> : (
        <>
          <Muted style={{ marginBottom: 12 }}>Balance <Figure style={{ color: T.ink }}>{pts(data.balance)}</Figure></Muted>
          <TableWrap>
            <Table>
              <thead><tr><Th>Date</Th><Th>Type</Th><Th>Details</Th><Th $r>Points</Th><Th>By</Th></tr></thead>
              <tbody>
                {data.ledger.map((l) => (
                  <tr key={l._id}>
                    <Td $nowrap><Figure style={{ color: T.muted, fontSize: 12 }}>{shortDateTime(l.createdAt)}</Figure></Td>
                    <Td $nowrap><Muted>{l.type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</Muted></Td>
                    <Td>{l.description}</Td>
                    <Td $r><Delta $up={l.points >= 0}>{l.points > 0 ? "+" : l.points < 0 ? "−" : ""}{pts(Math.abs(l.points))}</Delta></Td>
                    <Td $nowrap><Muted>{l.createdBy?.name || "System"}</Muted></Td>
                  </tr>
                ))}
                {!data.ledger.length && <tr><Td colSpan={5}><Muted>No entries yet</Muted></Td></tr>}
              </tbody>
            </Table>
          </TableWrap>
        </>
      )}
    </Modal>
  );
};

// ═══════════════════════════ TARGETS ═════════════════════════════════════
const monthRange = (offset = 0) => {
  const n = new Date();
  return [new Date(n.getFullYear(), n.getMonth() + offset, 1), new Date(n.getFullYear(), n.getMonth() + offset + 1, 0)];
};
const quarterRange = () => {
  const n = new Date();
  const q = Math.floor(n.getMonth() / 3) * 3;
  return [new Date(n.getFullYear(), q, 1), new Date(n.getFullYear(), q + 3, 0)];
};

const percentSplit = () => [
  { label: "25%", percent: 25, bonusPoints: 50, dueDate: "" },
  { label: "50%", percent: 50, bonusPoints: 100, dueDate: "" },
  { label: "75%", percent: 75, bonusPoints: 150, dueDate: "" },
  { label: "Target achieved", percent: 100, bonusPoints: 300, dueDate: "" },
  { label: "Super achiever", percent: 110, bonusPoints: 200, dueDate: "" },
];

const weeklySplit = (start, end) => {
  const s = new Date(start), e = new Date(end);
  if (isNaN(s) || isNaN(e) || e < s) return percentSplit();
  const days = Math.round((e - s) / 86400000) + 1;
  const weeks = Math.max(1, Math.ceil(days / 7));
  const rows = [];
  for (let i = 1; i <= weeks; i++) {
    const due = new Date(s);
    due.setDate(s.getDate() + i * 7 - 1);
    const dueDate = i === weeks || due > e ? e : due;
    rows.push({ label: `Week ${i}`, percent: Math.round((100 * i) / weeks), bonusPoints: 75, dueDate: toInput(dueDate) });
  }
  rows.push({ label: "Super achiever", percent: 110, bonusPoints: 200, dueDate: "" });
  return rows;
};

const emptyTarget = () => {
  const [s, e] = monthRange(0);
  return {
    staffIds: [], metric: "collection_value", title: "", targetAmount: "",
    startDate: toInput(s), endDate: toInput(e), milestones: percentSplit(), notes: "",
  };
};

const Targets = ({ staff }) => {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [status, setStatus] = useState("active");
  const [joinDate, setJoinDate] = useState("");

  const load = useCallback(() => {
    axios.get(`${API}/targets`, { ...auth(), params: status ? { status } : {} })
      .then((r) => setList(r.data)).catch((e) => alert(errMsg(e)));
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setMs = (i, k, v) => setForm((f) => ({ ...f, milestones: f.milestones.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }));
  const setPeriod = ([s, e]) => setForm((f) => ({ ...f, startDate: toInput(s), endDate: toInput(e) }));

  const prorate = () => {
    const s = new Date(form.startDate), e = new Date(form.endDate), j = new Date(joinDate);
    if (isNaN(j) || j <= s || j > e || !form.targetAmount) return alert("Enter a target amount and a joining date inside the period");
    const total = (e - s) / 86400000 + 1;
    const left = (e - j) / 86400000 + 1;
    set("targetAmount", String(Math.round((Number(form.targetAmount) * left) / total)));
  };

  const save = async (e) => {
    e.preventDefault();
    if (!editingId && !form.staffIds.length) return alert("Choose at least one staff member");
    const body = { ...form, milestones: form.milestones.map((m) => ({ ...m, dueDate: m.dueDate || null })) };
    try {
      const r = editingId
        ? await axios.put(`${API}/targets/${editingId}`, body, auth())
        : await axios.post(`${API}/targets`, body, auth());
      if (r.data?.warning) alert(r.data.warning);
      setForm(null);
      setEditingId(null);
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const edit = (t) => {
    setEditingId(t._id);
    setForm({
      staffIds: [t.staff?._id], metric: t.metric, title: t.title, targetAmount: String(t.targetAmount),
      startDate: toInput(t.startDate), endDate: toInput(t.endDate), notes: t.notes || "",
      milestones: t.milestones.map((m) => ({ _id: m._id, label: m.label, percent: m.percent, bonusPoints: m.bonusPoints, dueDate: m.dueDate ? toInput(m.dueDate) : "" })),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const act = async (t, action) => {
    if (action === "delete" && !window.confirm("Delete this target?")) return;
    if (action === "close" && !window.confirm("Close this target? Earned bonuses are kept and it stops changing.")) return;
    try {
      if (action === "delete") await axios.delete(`${API}/targets/${t._id}`, auth());
      else await axios.post(`${API}/targets/${t._id}/${action}`, {}, auth());
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const increase = async (t) => {
    const targetAmount = window.prompt(`Target of ${inr(t.targetAmount)} is completed. Enter the new, higher target amount (₹)`);
    if (!targetAmount) return;
    const bonusPoints = window.prompt("Bonus points for reaching the new amount", "0");
    if (bonusPoints === null) return;
    try {
      await axios.post(`${API}/targets/${t._id}/increase`, { targetAmount, bonusPoints }, auth());
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  const amount = Number(form?.targetAmount) || 0;

  return (
    <>
      {form ? (
        <Panel as="form" onSubmit={save}>
          <PanelTitle>{editingId ? "Edit target" : "New target"}</PanelTitle>
          <Grid>
            <Field>
              <Label htmlFor="t-metric">Measure</Label>
              <Select id="t-metric" value={form.metric} onChange={(e) => set("metric", e.target.value)}>
                <option value="collection_value">Collection value (₹)</option>
                <option value="order_value">Order value (₹)</option>
              </Select>
            </Field>
            <Field>
              <Label htmlFor="t-title">Title, optional</Label>
              <Input id="t-title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="December collection" />
            </Field>
            <Field>
              <Label htmlFor="t-amount">Target amount (₹)</Label>
              <Input id="t-amount" type="number" min="1" value={form.targetAmount} onChange={(e) => set("targetAmount", e.target.value)} required />
            </Field>
            <Field>
              <Label htmlFor="t-start">Start</Label>
              <Input id="t-start" type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} required />
            </Field>
            <Field>
              <Label htmlFor="t-end">End</Label>
              <Input id="t-end" type="date" value={form.endDate} onChange={(e) => set("endDate", e.target.value)} required />
            </Field>
            <Field>
              <Label as="span">Quick period</Label>
              <Row>
                <SecondaryBtn type="button" onClick={() => setPeriod(monthRange(0))}>This month</SecondaryBtn>
                <SecondaryBtn type="button" onClick={() => setPeriod(monthRange(1))}>Next month</SecondaryBtn>
                <SecondaryBtn type="button" onClick={() => setPeriod(quarterRange())}>This quarter</SecondaryBtn>
              </Row>
            </Field>
          </Grid>

          <Field>
            <Label htmlFor="t-join">Joined mid-period? Prorate the amount from their joining date</Label>
            <Row>
              <Input id="t-join" type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} style={{ width: 168 }} />
              <SecondaryBtn type="button" onClick={prorate}>Prorate</SecondaryBtn>
            </Row>
          </Field>

          {!editingId && (
            <Field>
              <Label as="span">Staff, {form.staffIds.length} selected. The same target is created for each person</Label>
              <Chips>
                {staff.filter((s) => s.isActive !== false).map((s) => {
                  const on = form.staffIds.includes(s._id);
                  return (
                    <Chip key={s._id} type="button" aria-pressed={on} $on={on}
                      onClick={() => set("staffIds", on ? form.staffIds.filter((x) => x !== s._id) : [...form.staffIds, s._id])}>
                      {s.name}
                    </Chip>
                  );
                })}
              </Chips>
            </Field>
          )}

          <SubHead>
            <PanelTitle as="h4" style={{ margin: 0 }}>Milestones</PanelTitle>
            <Row>
              <SecondaryBtn type="button" onClick={() => set("milestones", percentSplit())}>Split by %</SecondaryBtn>
              <SecondaryBtn type="button" onClick={() => set("milestones", weeklySplit(form.startDate, form.endDate))}>Split by week</SecondaryBtn>
              <SecondaryBtn type="button" onClick={() => set("milestones", [...form.milestones, { label: "", percent: 100, bonusPoints: 100, dueDate: "" }])}>
                <LuPlus {...ICON} /> Add milestone
              </SecondaryBtn>
            </Row>
          </SubHead>
          <Note>
            Each milestone pays its bonus once the staff member reaches that share of the target. A due date counts only
            activity up to that day, which suits weekly pacing. A milestone above 100% rewards over-achievement.
          </Note>
          {amount > 0 && (
            <div style={{ margin: "4px 0 16px", maxWidth: 560 }}>
              <MilestoneBar percent={0} milestones={form.milestones.map((m, i) => ({ ...m, _id: i, percent: Number(m.percent) || 0, amount: (amount * (Number(m.percent) || 0)) / 100, label: m.label || `${m.percent}%` }))} />
            </div>
          )}
          <TableWrap>
            <Table>
              <thead><tr><Th>Label</Th><Th>% of target</Th><Th $r>Amount</Th><Th>Due by, optional</Th><Th>Bonus points</Th><Th /></tr></thead>
              <tbody>
                {form.milestones.map((m, i) => (
                  <tr key={i}>
                    <Td><Input aria-label="Milestone label" value={m.label} onChange={(e) => setMs(i, "label", e.target.value)} /></Td>
                    <Td><Input aria-label="Percent of target" type="number" min="1" max="500" value={m.percent} onChange={(e) => setMs(i, "percent", e.target.value)} style={{ width: 88 }} /></Td>
                    <Td $r><Figure>{inr((amount * Number(m.percent || 0)) / 100)}</Figure></Td>
                    <Td><Input aria-label="Due date" type="date" value={m.dueDate || ""} min={form.startDate} max={form.endDate} onChange={(e) => setMs(i, "dueDate", e.target.value)} /></Td>
                    <Td><Input aria-label="Bonus points" type="number" min="0" value={m.bonusPoints} onChange={(e) => setMs(i, "bonusPoints", e.target.value)} style={{ width: 96 }} /></Td>
                    <Td $r><TextBtn type="button" aria-label="Remove milestone" onClick={() => set("milestones", form.milestones.filter((_, j) => j !== i))}><LuX {...ICON} /></TextBtn></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
          <Muted style={{ marginTop: 8 }}>
            Total bonus available <Figure style={{ color: T.ink }}>{pts(form.milestones.reduce((a, m) => a + (Number(m.bonusPoints) || 0), 0))}</Figure> points
          </Muted>

          <Field style={{ marginTop: 16 }}>
            <Label htmlFor="t-notes">Notes</Label>
            <Input id="t-notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
          <Actions>
            <SecondaryBtn type="button" onClick={() => { setForm(null); setEditingId(null); }}>Cancel</SecondaryBtn>
            <PrimaryBtn type="submit">{editingId ? "Save changes" : "Create target"}</PrimaryBtn>
          </Actions>
        </Panel>
      ) : (
        <Toolbar>
          <PrimaryBtn onClick={() => setForm(emptyTarget())}><LuPlus {...ICON} /> New target</PrimaryBtn>
          <Select aria-label="Show" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active targets</option>
            <option value="closed">Closed targets</option>
            <option value="">All targets</option>
          </Select>
        </Toolbar>
      )}

      <Panel>
        <PanelTitle>Target vs achieved</PanelTitle>
        <TableWrap>
          <Table>
            <thead><tr><Th>Staff</Th><Th>Target</Th><Th $r>Achieved</Th><Th style={{ minWidth: 220 }}>Progress</Th><Th>Milestones</Th><Th /></tr></thead>
            <tbody>
              {list.map((t) => {
                const done = t.milestones.filter((m) => m.reached).length;
                return (
                  <tr key={t._id}>
                    <Td $strong $nowrap>{t.staff?.name || "—"}</Td>
                    <Td>
                      <div>{t.title || METRIC[t.metric]}</div>
                      <Muted style={{ whiteSpace: "nowrap" }}>{METRIC_SHORT[t.metric]} · {periodLabel(t.startDate, t.endDate)}</Muted>
                    </Td>
                    <Td $r $nowrap>
                      <Figure>{inr(t.achieved)}</Figure>
                      <Muted>of <Figure>{inr(t.targetAmount)}</Figure></Muted>
                    </Td>
                    <Td>
                      <MilestoneBar percent={t.percentAchieved} milestones={t.milestones} />
                      <Muted><Figure>{t.percentAchieved.toFixed(0)}%</Figure></Muted>
                    </Td>
                    <Td>
                      <div><Figure>{done}</Figure> of <Figure>{t.milestones.length}</Figure> reached</div>
                      <Muted style={{ whiteSpace: "nowrap" }}>
                        {t.nextMilestone ? <>Next {t.nextMilestone.label}, <Figure>{inr(t.nextMilestone.remaining)}</Figure> to go</> : "All done"}
                      </Muted>
                    </Td>
                    <Td $r $nowrap>
                      {t.status === "active" ? (
                        <>
                          {t.achieved >= t.targetAmount && <TextBtn onClick={() => increase(t)}>Increase</TextBtn>}
                          <TextBtn onClick={() => edit(t)}>Edit</TextBtn>
                          <TextBtn onClick={() => act(t, "close")}>Close</TextBtn>
                          {!t.locked && <TextBtn $danger onClick={() => act(t, "delete")}>Delete</TextBtn>}
                        </>
                      ) : (
                        <TextBtn onClick={() => act(t, "reopen")}>Reopen</TextBtn>
                      )}
                    </Td>
                  </tr>
                );
              })}
              {!list.length && <tr><Td colSpan={6}><Muted>No targets yet</Muted></Td></tr>}
            </tbody>
          </Table>
        </TableWrap>
        <Note>Marks on each bar are milestones. Filled marks are reached, hover a mark for its amount and bonus</Note>
      </Panel>
    </>
  );
};

// ═══════════════════════════ REWARDS ═════════════════════════════════════
const MAX_PHOTOS = 6;
const MAX_PHOTO_MB = 5;
const emptyReward = { name: "", description: "", details: "", terms: "", type: "gift", pointsCost: "", cashValue: "", stock: "", active: true, images: [] };

const Rewards = () => {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(null);
  const [keep, setKeep] = useState([]); // existing photo paths, in order
  const [files, setFiles] = useState([]); // [{file, url}]
  const [saving, setSaving] = useState(false);
  const load = () => axios.get(`${API}/rewards`, auth()).then((r) => setList(r.data)).catch((e) => alert(errMsg(e)));
  useEffect(() => { load(); }, []);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const open = (r) => {
    setForm(r ? { ...r, stock: r.stock ?? "" } : { ...emptyReward });
    setKeep(r ? [...(r.images || [])] : []);
    setFiles([]);
  };

  const addFiles = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    const room = MAX_PHOTOS - keep.length - files.length;
    const tooBig = picked.filter((f) => f.size > MAX_PHOTO_MB * 1024 * 1024);
    if (tooBig.length) alert(`These photos are larger than ${MAX_PHOTO_MB} MB and were skipped: ${tooBig.map((f) => f.name).join(", ")}`);
    const ok = picked.filter((f) => f.size <= MAX_PHOTO_MB * 1024 * 1024);
    if (ok.length > room) alert(`A reward can have at most ${MAX_PHOTOS} photos. Only the first ${Math.max(0, room)} were added.`);
    setFiles((cur) => [...cur, ...ok.slice(0, Math.max(0, room)).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };

  const makeCover = (p) => setKeep((k) => [p, ...k.filter((x) => x !== p)]);

  const save = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    for (const k of ["name", "description", "details", "terms", "type", "pointsCost", "cashValue", "stock"]) {
      fd.append(k, form[k] ?? "");
    }
    fd.append("active", form.active ? "true" : "false");
    if (form._id) fd.append("keepImages", JSON.stringify(keep));
    files.forEach((f) => fd.append("photos", f.file));
    setSaving(true);
    try {
      if (form._id) await axios.put(`${API}/rewards/${form._id}`, fd, auth());
      else await axios.post(`${API}/rewards`, fd, auth());
      setForm(null);
      setFiles([]);
      load();
    } catch (err) {
      alert(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  const toggle = (r) => {
    const fd = new FormData();
    fd.append("active", r.active ? "false" : "true");
    axios.put(`${API}/rewards/${r._id}`, fd, auth()).then(load).catch((e) => alert(errMsg(e)));
  };

  const photoCount = keep.length + files.length;

  return (
    <>
      {form ? (
        <Panel as="form" onSubmit={save}>
          <PanelTitle>{form._id ? "Edit reward" : "New reward"}</PanelTitle>
          <Grid>
            <Field><Label htmlFor="r-name">Name</Label><Input id="r-name" value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={100} /></Field>
            <Field>
              <Label htmlFor="r-type">Type</Label>
              <Select id="r-type" value={form.type} onChange={(e) => set("type", e.target.value)}>
                {Object.entries(REWARD_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field><Label htmlFor="r-cost">Points cost</Label><Input id="r-cost" type="number" min="1" value={form.pointsCost} onChange={(e) => set("pointsCost", e.target.value)} required /></Field>
            {form.type === "cash" && (
              <Field><Label htmlFor="r-cash">Cash amount (₹)</Label><Input id="r-cash" type="number" min="1" value={form.cashValue} onChange={(e) => set("cashValue", e.target.value)} required /></Field>
            )}
            <Field><Label htmlFor="r-stock">Stock, blank for unlimited</Label><Input id="r-stock" type="number" min="0" value={form.stock ?? ""} onChange={(e) => set("stock", e.target.value)} /></Field>
          </Grid>
          <Field>
            <Label htmlFor="r-desc">Short description, shown on the card</Label>
            <Input id="r-desc" value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={200} placeholder="Boat Airdopes 141, black" />
          </Field>
          <Field>
            <Label htmlFor="r-details">Full details</Label>
            <TextArea id="r-details" rows={4} value={form.details} onChange={(e) => set("details", e.target.value)} maxLength={3000}
              placeholder="Brand, model, size, colour, what's in the box, how it will be given" />
          </Field>
          <Field>
            <Label htmlFor="r-terms">Terms</Label>
            <TextArea id="r-terms" rows={3} value={form.terms} onChange={(e) => set("terms", e.target.value)} maxLength={2000}
              placeholder="Delivered within 7 days of approval. Voucher valid for 6 months" />
          </Field>

          <Field>
            <Label as="span">Photos <Figure style={{ color: T.muted }}>{photoCount}/{MAX_PHOTOS}</Figure>. The first photo is the cover</Label>
            <Photos>
              {keep.map((p, i) => (
                <Thumb key={p}>
                  <img src={imgUrl(p)} alt="" />
                  {i === 0 && <CoverTag>Cover</CoverTag>}
                  <ThumbActions>
                    {i !== 0 && <button type="button" onClick={() => makeCover(p)} aria-label="Make cover"><LuStar {...ICON} /></button>}
                    <button type="button" onClick={() => setKeep((k) => k.filter((x) => x !== p))} aria-label="Remove photo"><LuX {...ICON} /></button>
                  </ThumbActions>
                </Thumb>
              ))}
              {files.map((f, i) => (
                <Thumb key={f.url}>
                  <img src={f.url} alt="" />
                  {keep.length === 0 && i === 0 ? <CoverTag>Cover</CoverTag> : <CoverTag $new>New</CoverTag>}
                  <ThumbActions>
                    <button type="button" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(f.url); setFiles((cur) => cur.filter((x) => x !== f)); }}><LuX {...ICON} /></button>
                  </ThumbActions>
                </Thumb>
              ))}
              {photoCount < MAX_PHOTOS && (
                <AddPhoto>
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={addFiles} aria-label="Add photos" />
                  <LuImagePlus size={20} strokeWidth={1.5} aria-hidden />
                  <span>Add photos</span>
                  <small>JPG, PNG or WEBP, up to {MAX_PHOTO_MB} MB</small>
                </AddPhoto>
              )}
            </Photos>
          </Field>

          <Check>
            <input type="checkbox" checked={!!form.active} onChange={(e) => set("active", e.target.checked)} />
            Show this reward to staff
          </Check>
          <Actions>
            <SecondaryBtn type="button" onClick={() => setForm(null)}>Cancel</SecondaryBtn>
            <PrimaryBtn type="submit" disabled={saving}>{saving ? "Uploading" : "Save reward"}</PrimaryBtn>
          </Actions>
        </Panel>
      ) : (
        <Toolbar><PrimaryBtn onClick={() => open(null)}><LuPlus {...ICON} /> New reward</PrimaryBtn></Toolbar>
      )}
      <Panel>
        <PanelTitle>Catalog</PanelTitle>
        <TableWrap>
          <Table>
            <thead><tr><Th style={{ width: 56 }} /><Th>Reward</Th><Th>Type</Th><Th $r>Points</Th><Th $r>Value</Th><Th $r>Stock</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r._id} style={{ opacity: r.active ? 1 : 0.6 }}>
                  <Td><RewardPhoto src={r.images?.[0]} size={44} /></Td>
                  <Td>
                    <div style={{ fontWeight: 500 }}>{r.name}</div>
                    <Muted>{[r.description, r.images?.length > 1 && `${r.images.length} photos`].filter(Boolean).join(" · ")}</Muted>
                  </Td>
                  <Td>{REWARD_TYPES[r.type]}</Td>
                  <Td $r><Figure>{pts(r.pointsCost)}</Figure></Td>
                  <Td $r><Figure>{r.type === "cash" ? inr(r.cashValue) : "—"}</Figure></Td>
                  <Td $r><Figure>{r.stock == null ? "∞" : r.stock}</Figure></Td>
                  <Td><Muted>{r.active ? "Shown" : "Hidden"}</Muted></Td>
                  <Td $r $nowrap>
                    <TextBtn onClick={() => { open(r); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</TextBtn>
                    <TextBtn onClick={() => toggle(r)}>{r.active ? "Hide" : "Show"}</TextBtn>
                  </Td>
                </tr>
              ))}
              {!list.length && <tr><Td colSpan={8}><Muted>No rewards yet. Add a few, with photos, so staff have something to aim for</Muted></Td></tr>}
            </tbody>
          </Table>
        </TableWrap>
      </Panel>
    </>
  );
};

// ═══════════════════════════ REDEMPTIONS ═════════════════════════════════
const Redemptions = ({ onPending }) => {
  const [status, setStatus] = useState("Pending");
  const [list, setList] = useState([]);
  const [payout, setPayout] = useState({});

  const load = useCallback(() => {
    axios.get(`${API}/redemptions`, { ...auth(), params: status ? { status } : {} })
      .then((r) => {
        setList(r.data);
        if (status === "Pending") onPending(r.data.length);
      })
      .catch((e) => alert(errMsg(e)));
  }, [status, onPending]);
  useEffect(() => { load(); }, [load]);

  const act = async (r, action) => {
    let adminNote;
    if (action === "reject") {
      adminNote = window.prompt("Reason for rejecting, shown to the staff member:");
      if (adminNote === null) return;
    }
    try {
      await axios.post(`${API}/redemptions/${r._id}/${action}`, { adminNote, payoutVia: payout[r._id] || r.payoutVia }, auth());
      load();
    } catch (err) {
      alert(errMsg(err));
    }
  };

  return (
    <Panel>
      <PanelHead>
        <PanelTitle>Redemption requests</PanelTitle>
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {[["Pending", "Pending"], ["Approved", "Approved"], ["Fulfilled", "Given"], ["Rejected", "Rejected"], ["Cancelled", "Cancelled"], ["", "All"]].map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </PanelHead>
      <Note>
        Points are held when staff request a reward and returned if you reject it. Cash rewards set to add to salary go
        into the next salary record you create for that person, and are marked given when that salary is paid
      </Note>
      <TableWrap>
        <Table>
          <thead><tr><Th>Requested</Th><Th>Staff</Th><Th>Reward</Th><Th $r>Points</Th><Th>Status</Th><Th>Payout</Th><Th /></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r._id}>
                <Td $nowrap><Figure style={{ color: T.muted, fontSize: 12 }}>{shortDateTime(r.createdAt)}</Figure></Td>
                <Td $strong $nowrap>{r.staffName}</Td>
                <Td>
                  <RewardCell>
                    <RewardPhoto src={r.rewardImage} size={40} />
                    <div>
                      <div>{r.rewardName}{r.rewardType === "cash" && <Muted as="span"> · <Figure>{inr(r.cashValue)}</Figure></Muted>}</div>
                      {r.staffNote && <Muted>“{r.staffNote}”</Muted>}
                      {r.adminNote && <Muted>You: {r.adminNote}</Muted>}
                    </div>
                  </RewardCell>
                </Td>
                <Td $r><Figure>{pts(r.pointsCost)}</Figure></Td>
                <Td><Status s={r.status} /></Td>
                <Td $nowrap>
                  {r.rewardType !== "cash" ? <Muted>—</Muted> : r.status === "Pending" ? (
                    <Select aria-label="Payout" value={payout[r._id] || r.payoutVia || "salary"} onChange={(e) => setPayout({ ...payout, [r._id]: e.target.value })}>
                      <option value="salary">Add to salary</option>
                      <option value="direct">Pay directly</option>
                    </Select>
                  ) : <Muted>{r.payoutVia === "salary" ? (r.salary ? "In salary" : "Next salary") : "Direct"}</Muted>}
                </Td>
                <Td $r $nowrap>
                  {r.status === "Pending" && (
                    <>
                      <PrimaryBtn style={{ height: 32 }} onClick={() => act(r, "approve")}>Approve</PrimaryBtn>
                      <TextBtn $danger onClick={() => act(r, "reject")}>Reject</TextBtn>
                    </>
                  )}
                  {r.status === "Approved" && !(r.rewardType === "cash" && r.payoutVia === "salary") && (
                    <SecondaryBtn style={{ height: 32 }} onClick={() => act(r, "fulfill")}>Mark given</SecondaryBtn>
                  )}
                  {r.status === "Approved" && !r.salary && <TextBtn $danger onClick={() => act(r, "reject")}>Reject</TextBtn>}
                </Td>
              </tr>
            ))}
            {!list.length && <tr><Td colSpan={7}><Muted>Nothing here</Muted></Td></tr>}
          </tbody>
        </Table>
      </TableWrap>
    </Panel>
  );
};

// ═══════════════════════════ SETTINGS ════════════════════════════════════
const SettingsTab = ({ staff }) => {
  const [s, setS] = useState(null);
  useEffect(() => {
    axios.get(`${API}/settings`, auth()).then((r) => setS({ ...r.data, startDate: toInput(r.data.startDate), excludedStaff: r.data.excludedStaff.map(String) }))
      .catch((e) => alert(errMsg(e)));
  }, []);
  if (!s) return <Muted>Loading</Muted>;
  const set = (k, v) => setS((x) => ({ ...x, [k]: v }));

  const save = async (e) => {
    e.preventDefault();
    try {
      await axios.put(`${API}/settings`, s, auth());
      alert("Saved. Points have been recalculated.");
    } catch (err) {
      alert(errMsg(err));
    }
  };

  return (
    <Panel as="form" onSubmit={save}>
      <PanelTitle>How points work</PanelTitle>
      <Grid>
        <Field>
          <Label htmlFor="s-ord">Points per ₹1,000 of approved orders</Label>
          <Input id="s-ord" type="number" min="0" step="0.1" value={s.orderPointsPer1000} onChange={(e) => set("orderPointsPer1000", e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="s-col">Points per ₹1,000 collected</Label>
          <Input id="s-col" type="number" min="0" step="0.1" value={s.collectionPointsPer1000} onChange={(e) => set("collectionPointsPer1000", e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="s-val">Value of 1 point (₹)</Label>
          <Input id="s-val" type="number" min="0" step="0.01" value={s.pointValueRupees} onChange={(e) => set("pointValueRupees", e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="s-exp">Points expire after, in months. 0 for never</Label>
          <Input id="s-exp" type="number" min="0" value={s.expiryMonths} onChange={(e) => set("expiryMonths", e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="s-min">Minimum balance to redeem</Label>
          <Input id="s-min" type="number" min="0" value={s.minRedeemPoints} onChange={(e) => set("minRedeemPoints", e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="s-start">Count activity from</Label>
          <Input id="s-start" type="date" value={s.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </Field>
      </Grid>
      <Check>
        <input type="checkbox" checked={s.collectionsRequireVerification} onChange={(e) => set("collectionsRequireVerification", e.target.checked)} />
        Collections earn points only after they are verified (recommended)
      </Check>
      <Check>
        <input type="checkbox" checked={s.enabled} onChange={(e) => set("enabled", e.target.checked)} />
        Rewards programme is running. Untick to pause earning and redeeming
      </Check>

      <Field style={{ marginTop: 16 }}>
        <Label as="span">Staff taking part. Untick a name to exclude that person</Label>
        <Chips>
          {staff.map((u) => {
            const out = s.excludedStaff.includes(u._id);
            return (
              <Chip key={u._id} type="button" aria-pressed={!out} $on={!out}
                onClick={() => set("excludedStaff", out ? s.excludedStaff.filter((x) => x !== u._id) : [...s.excludedStaff, u._id])}>
                {u.name}
              </Chip>
            );
          })}
        </Chips>
      </Field>
      <Note>
        Points are calculated from approved orders and collections each month. If an order is later cancelled, or a
        collection is edited, deleted or marked not verified, the points adjust automatically. Changing the rates or the
        start date recalculates everyone's points from that date
      </Note>
      <Actions><PrimaryBtn type="submit">Save rules</PrimaryBtn></Actions>
    </Panel>
  );
};

// ═══════════════════════════ SHARED UI ═══════════════════════════════════
const Modal = ({ title, onClose, children, wide }) => {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <SheetBackdrop onClick={onClose}>
      <SheetBox $wide={wide} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <PanelHead>
          <PanelTitle style={{ margin: 0 }}>{title}</PanelTitle>
          <TextBtn type="button" onClick={onClose} aria-label="Close"><LuX {...ICON} /></TextBtn>
        </PanelHead>
        {children}
      </SheetBox>
    </SheetBackdrop>
  );
};

const Container = styled.div`
  padding: 32px;
  max-width: 1440px;
  margin: 0 auto;
  color: ${T.ink};
  font-size: 14px;
  line-height: 20px;
  @media (max-width: 768px) { padding: 72px 16px 32px; }
`;
const Header = styled.div`margin-bottom: 20px;`;
const Title = styled.h1`margin: 0; font-size: 28px; line-height: 36px; font-weight: 500; color: ${T.ink};`;
const Sub = styled.p`margin: 4px 0 0; color: ${T.text2};`;
const Tabs = styled.div`display: flex; gap: 4px; border-bottom: 1px solid ${T.line}; margin-bottom: 24px; overflow-x: auto;`;
const TabBtn = styled.button`
  display: inline-flex; align-items: center; gap: 8px;
  height: 40px; padding: 0 12px; margin-bottom: -1px;
  background: none; border: none; cursor: pointer; white-space: nowrap; font: inherit; font-size: 14px;
  color: ${(p) => (p.$active ? T.ink : T.text2)};
  font-weight: ${(p) => (p.$active ? 500 : 400)};
  border-bottom: 2px solid ${(p) => (p.$active ? T.accent : "transparent")};
  transition: color 150ms ${T.ease}, border-color 150ms ${T.ease};
  &:hover { color: ${T.ink}; }
  &:focus-visible { outline: 2px solid ${T.accent}; outline-offset: -2px; border-radius: 6px; }
`;
const Count = styled(Figure)`
  min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 6px;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${T.accent}; color: #fff; font-size: 12px;
`;
const Cards = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px;`;
const surface = `background: ${T.surface}; border-radius: 12px; box-shadow: inset 0 0 0 1px ${T.line}, 0 1px 2px rgba(0, 0, 0, 0.04);`;
const Card = styled.div`${surface} padding: 20px;

  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;
const CardLabel = styled.div`color: ${T.text2};`;
const CardValue = styled(Figure)`display: block; margin: 8px 0 4px; font-size: 28px; line-height: 32px; font-weight: 500; color: ${T.ink};`;
const Panel = styled.div`${surface} padding: 20px; margin-bottom: 24px;

  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;
const PanelHead = styled.div`display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px;`;
const SubHead = styled(PanelHead)`margin: 24px 0 8px;`;
const PanelTitle = styled.h3`margin: 0 0 12px; color: ${T.ink}; font-size: 16px; line-height: 24px; font-weight: 500;`;
const Toolbar = styled.div`display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px;
  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;
const Row = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap;`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0 16px;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px;`;
const Label = styled.label`font-size: 13px; line-height: 20px; color: ${T.text2};`;
const field = `
  height: 36px; padding: 0 12px; box-sizing: border-box;
  border: 1px solid ${T.lineStrong}; border-radius: 8px; background: ${T.surface}; color: ${T.ink};
  font: inherit; font-size: 14px;
  transition: border-color 150ms ${T.ease};
  &:hover { border-color: rgba(31, 41, 55, 0.24); }
  &:focus { outline: 2px solid ${T.accent}; outline-offset: 0; border-color: transparent; }
`;
const Input = styled.input`${field} width: 100%;`;
const Select = styled.select`${field} padding-right: 32px;`;
const TextArea = styled.textarea`${field} height: auto; padding: 8px 12px; width: 100%; resize: vertical; line-height: 20px;`;
const Check = styled.label`display: flex; gap: 8px; align-items: center; margin: 8px 0; color: ${T.ink}; input { accent-color: var(--nb-blue); width: 16px; height: 16px; }`;
const Actions = styled.div`display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px;`;
const TableWrap = styled.div`overflow-x: auto;
  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;
const Table = styled.table`width: 100%; border-collapse: collapse;`;
const Th = styled.th`
  text-align: ${(p) => (p.$r ? "right" : "left")}; height: 36px; padding: 0 12px;
  border-bottom: 1px solid ${T.line}; color: ${T.muted}; font-size: 13px; font-weight: 400; white-space: nowrap;
`;
const Td = styled.td`
  text-align: ${(p) => (p.$r ? "right" : "left")}; padding: 12px; vertical-align: middle;
  border-bottom: 1px solid ${T.line}; color: ${T.ink};
  font-weight: ${(p) => (p.$strong ? 500 : 400)};
  ${(p) => p.$nowrap && "white-space: nowrap;"}
  tr:last-child > & { border-bottom: none; }
`;
const Muted = styled.div`color: ${T.muted}; font-size: 13px; line-height: 20px;`;
const Note = styled.p`color: ${T.muted}; font-size: 13px; line-height: 20px; margin: 12px 0 0;`;
const Trend = styled.span`display: inline-flex; align-items: center; gap: 4px; color: ${(p) => (p.$up ? T.pos : T.neg)};`;
const Chips = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const Chip = styled.button`
  height: 32px; padding: 0 12px; border-radius: 8px; cursor: pointer; font: inherit; font-size: 13px;
  border: 1px solid ${(p) => (p.$on ? T.accent : T.lineStrong)};
  background: ${(p) => (p.$on ? "var(--nb-blue-light)" : T.surface)};
  color: ${(p) => (p.$on ? "var(--nb-blue-medium)" : T.text2)};
  transition: background-color 150ms ${T.ease}, border-color 150ms ${T.ease}, color 150ms ${T.ease};
  &:focus-visible { outline: 2px solid ${T.accent}; outline-offset: 2px; }
`;
const RewardCell = styled.div`display: flex; align-items: center; gap: 12px;`;
const Photos = styled.div`display: flex; gap: 12px; flex-wrap: wrap;`;
const Thumb = styled.div`
  position: relative; width: 120px; height: 120px; border-radius: 12px; overflow: hidden;
  background: ${T.raised}; box-shadow: inset 0 0 0 1px ${T.line};
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
const ThumbActions = styled.div`
  position: absolute; right: 4px; bottom: 4px; display: flex; gap: 4px;
  button {
    width: 28px; height: 28px; border: none; border-radius: 6px; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    background: rgba(255, 255, 255, 0.92); color: ${T.ink}; box-shadow: inset 0 0 0 1px ${T.line};
    transition: background-color 150ms ${T.ease};
    &:hover { background: rgba(255, 255, 255, 0.14); }
  }
`;
const CoverTag = styled.span`
  position: absolute; top: 4px; left: 4px; height: 20px; padding: 0 6px; border-radius: 4px;
  display: inline-flex; align-items: center; font-size: 12px;
  background: ${(p) => (p.$new ? "rgba(255, 255, 255, 0.92)" : T.ink)}; color: ${(p) => (p.$new ? T.ink : "#fff")};
`;
const AddPhoto = styled.label`
  position: relative; width: 120px; height: 120px; box-sizing: border-box; padding: 8px; border-radius: 12px;
  border: 1.5px dashed ${T.lineStrong}; color: ${T.text2}; cursor: pointer; text-align: center;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
  transition: border-color 150ms ${T.ease}, color 150ms ${T.ease};
  small { color: ${T.muted}; font-size: 12px; line-height: 16px; }
  input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  &:hover { border-color: ${T.accent}; color: ${T.accent}; }
  &:focus-within { outline: 2px solid ${T.accent}; outline-offset: 2px; }
`;

export default GamificationAdmin;
