import React, { useState, useEffect, useCallback, useMemo } from "react";
import styled from "styled-components";
import axios from "axios";
import Layout from "../components/Layout";
import { fmtDate, fmtDateTime } from "../utils/dateFormat";

const API = "https://backend.laxmilube.in/api/gamification";
const auth = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
});
const inr = (n) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
const pts = (n) => Math.round(n || 0).toLocaleString("en-IN");
const errMsg = (e) => e.response?.data?.message || e.message || "Something went wrong";
const toInput = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const METRIC = { order_value: "Order value", collection_value: "Collection value" };

const TABS = [
  ["overview", "Leaderboard & balances"],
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
          <Title>Staff Rewards</Title>
          <Sub>Points, targets and rewards for your sales staff</Sub>
        </Header>
        <Tabs>
          {TABS.map(([k, label]) => (
            <TabBtn key={k} $active={tab === k} onClick={() => setTab(k)}>
              {label}
              {k === "redemptions" && pending > 0 && <Badge>{pending}</Badge>}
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
    value={`${value.year}-${String(value.month).padStart(2, "0")}`}
    onChange={(e) => {
      const [y, m] = e.target.value.split("-").map(Number);
      if (y && m) onChange({ year: y, month: m });
    }}
    style={{ width: 170 }}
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

  if (!data) return <Muted>Loading…</Muted>;
  const t = data.totals;
  return (
    <>
      <Cards>
        <Card>
          <CardLabel>Points outstanding</CardLabel>
          <CardValue>{pts(t.outstandingPoints)}</CardValue>
          <CardHint>Worth {inr(t.liabilityRupees)} at {inr(data.settings.pointValueRupees)}/point</CardHint>
        </Card>
        <Card>
          <CardLabel>Issued this month</CardLabel>
          <CardValue>{pts(data.month.issued)}</CardValue>
          <CardHint>Adjustments: {pts(data.month.adjustments)}</CardHint>
        </Card>
        <Card>
          <CardLabel>Redeemed this month</CardLabel>
          <CardValue>{pts(data.month.redeemed)}</CardValue>
          <CardHint>Expired: {pts(data.month.expired)}</CardHint>
        </Card>
        <Card>
          <CardLabel>Cash rewards owed</CardLabel>
          <CardValue>{inr(t.approvedCashOwed)}</CardValue>
          <CardHint>{t.pendingRedemptions} request(s) awaiting approval</CardHint>
        </Card>
      </Cards>

      <Panel>
        <PanelHead>
          <PanelTitle>Leaderboard</PanelTitle>
          <Row>
            <MonthPicker value={period} onChange={setPeriod} />
            <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="pointsEarned">Rank by points earned</option>
              <option value="collectionValue">Rank by collection</option>
              <option value="orderValue">Rank by orders</option>
              <option value="improvementPct">Most improved</option>
            </Select>
            <Ghost onClick={() => axios.post(`${API}/sync`, {}, auth()).then(load).catch((e) => alert(errMsg(e)))}>
              Recalculate
            </Ghost>
          </Row>
        </PanelHead>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>#</Th><Th>Staff</Th><Th $r>Orders</Th><Th $r>Collection</Th>
                <Th $r>Points earned</Th><Th $r>vs last month</Th><Th $r>Balance</Th><Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => (
                <tr key={s.staffId}>
                  <Td>{i + 1}</Td>
                  <Td><b>{s.name}</b></Td>
                  <Td $r>{inr(s.orderValue)}</Td>
                  <Td $r>{inr(s.collectionValue)}</Td>
                  <Td $r>{pts(s.pointsEarned)}</Td>
                  <Td $r>
                    {s.improvementPct == null ? <Muted>—</Muted> : (
                      <Delta $up={s.improvementPct >= 0}>
                        {s.improvementPct >= 0 ? "▲" : "▼"} {Math.abs(s.improvementPct).toFixed(0)}%
                      </Delta>
                    )}
                  </Td>
                  <Td $r><b>{pts(s.balance)}</b></Td>
                  <Td $r>
                    <SmallBtn onClick={() => setAdjusting(s)}>Adjust</SmallBtn>
                    <SmallBtn onClick={() => setLedgerFor(s)}>History</SmallBtn>
                  </Td>
                </tr>
              ))}
              {!rows.length && <tr><Td colSpan={8}><Muted>No staff enrolled.</Muted></Td></tr>}
            </tbody>
          </Table>
        </TableWrap>
        <Note>"vs last month" compares this month so far with the same days of last month.</Note>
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
    <Modal onClose={onClose} title={`Adjust points — ${staff.name}`}>
      <form onSubmit={submit}>
        <Field>
          <Label>Points (use a minus sign to deduct)</Label>
          <Input type="number" step="1" value={points} onChange={(e) => setPoints(e.target.value)} required />
        </Field>
        <Field>
          <Label>Reason (staff will see this)</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={200} />
        </Field>
        <Muted>Current balance: {pts(staff.balance)}</Muted>
        <Actions><Primary type="submit">Save adjustment</Primary></Actions>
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
    <Modal onClose={onClose} title={`Points history — ${staff.name}`} wide>
      {!data ? <Muted>Loading…</Muted> : (
        <>
          <p>Balance: <b>{pts(data.balance)}</b></p>
          <LedgerList entries={data.ledger} showBy />
        </>
      )}
    </Modal>
  );
};

export const LedgerList = ({ entries, showBy }) => (
  <TableWrap>
    <Table>
      <thead><tr><Th>Date</Th><Th>Type</Th><Th>Details</Th><Th $r>Points</Th>{showBy && <Th>By</Th>}</tr></thead>
      <tbody>
        {entries.map((l) => (
          <tr key={l._id}>
            <Td>{fmtDateTime(l.createdAt)}</Td>
            <Td><TypeTag>{l.type.replace("_", " ")}</TypeTag></Td>
            <Td>{l.description}</Td>
            <Td $r><Delta $up={l.points >= 0}>{l.points > 0 ? "+" : ""}{pts(l.points)}</Delta></Td>
            {showBy && <Td>{l.createdBy?.name || "System"}</Td>}
          </tr>
        ))}
        {!entries.length && <tr><Td colSpan={5}><Muted>No entries yet.</Muted></Td></tr>}
      </tbody>
    </Table>
  </TableWrap>
);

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

  const amount = Number(form?.targetAmount) || 0;

  return (
    <>
      {form ? (
        <Panel as="form" onSubmit={save}>
          <PanelTitle>{editingId ? "Edit target" : "New target"}</PanelTitle>
          <Grid>
            <Field>
              <Label>Measure</Label>
              <Select value={form.metric} onChange={(e) => set("metric", e.target.value)}>
                <option value="collection_value">Collection value (₹)</option>
                <option value="order_value">Order value (₹)</option>
              </Select>
            </Field>
            <Field>
              <Label>Title (optional)</Label>
              <Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. December collection" />
            </Field>
            <Field>
              <Label>Target amount (₹)</Label>
              <Input type="number" min="1" value={form.targetAmount} onChange={(e) => set("targetAmount", e.target.value)} required />
            </Field>
            <Field>
              <Label>Start</Label>
              <Input type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} required />
            </Field>
            <Field>
              <Label>End</Label>
              <Input type="date" value={form.endDate} onChange={(e) => set("endDate", e.target.value)} required />
            </Field>
            <Field>
              <Label>Quick period</Label>
              <Row>
                <SmallBtn type="button" onClick={() => setPeriod(monthRange(0))}>This month</SmallBtn>
                <SmallBtn type="button" onClick={() => setPeriod(monthRange(1))}>Next month</SmallBtn>
                <SmallBtn type="button" onClick={() => setPeriod(quarterRange())}>This quarter</SmallBtn>
              </Row>
            </Field>
          </Grid>

          <Field>
            <Label>Joined mid-period? Prorate the amount</Label>
            <Row>
              <Input type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} style={{ width: 170 }} />
              <SmallBtn type="button" onClick={prorate}>Prorate</SmallBtn>
            </Row>
          </Field>

          {!editingId && (
            <Field>
              <Label>Staff ({form.staffIds.length} selected) — the same target is created for each person</Label>
              <Chips>
                {staff.filter((s) => s.isActive !== false).map((s) => {
                  const on = form.staffIds.includes(s._id);
                  return (
                    <Chip key={s._id} type="button" $on={on}
                      onClick={() => set("staffIds", on ? form.staffIds.filter((x) => x !== s._id) : [...form.staffIds, s._id])}>
                      {s.name}
                    </Chip>
                  );
                })}
              </Chips>
            </Field>
          )}

          <PanelHead style={{ marginTop: 16 }}>
            <PanelTitle as="h4">Milestones</PanelTitle>
            <Row>
              <SmallBtn type="button" onClick={() => set("milestones", percentSplit())}>Split by %</SmallBtn>
              <SmallBtn type="button" onClick={() => set("milestones", weeklySplit(form.startDate, form.endDate))}>Split by week</SmallBtn>
              <SmallBtn type="button" onClick={() => set("milestones", [...form.milestones, { label: "", percent: 100, bonusPoints: 100, dueDate: "" }])}>+ Add</SmallBtn>
            </Row>
          </PanelHead>
          <Note>
            Each milestone pays its bonus once the staff member reaches that share of the target. Use a due date for weekly
            pacing: only activity up to that date counts. Add a milestone above 100% to reward over-achievement.
          </Note>
          <TableWrap>
            <Table>
              <thead><tr><Th>Label</Th><Th>% of target</Th><Th $r>Amount</Th><Th>Due by (optional)</Th><Th>Bonus points</Th><Th /></tr></thead>
              <tbody>
                {form.milestones.map((m, i) => (
                  <tr key={i}>
                    <Td><Input value={m.label} onChange={(e) => setMs(i, "label", e.target.value)} /></Td>
                    <Td><Input type="number" min="1" max="500" value={m.percent} onChange={(e) => setMs(i, "percent", e.target.value)} style={{ width: 90 }} /></Td>
                    <Td $r>{inr((amount * Number(m.percent || 0)) / 100)}</Td>
                    <Td><Input type="date" value={m.dueDate || ""} min={form.startDate} max={form.endDate} onChange={(e) => setMs(i, "dueDate", e.target.value)} /></Td>
                    <Td><Input type="number" min="0" value={m.bonusPoints} onChange={(e) => setMs(i, "bonusPoints", e.target.value)} style={{ width: 100 }} /></Td>
                    <Td><SmallBtn type="button" onClick={() => set("milestones", form.milestones.filter((_, j) => j !== i))}>Remove</SmallBtn></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
          <Muted>Total bonus available: {pts(form.milestones.reduce((a, m) => a + (Number(m.bonusPoints) || 0), 0))} points</Muted>

          <Field>
            <Label>Notes</Label>
            <Input value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
          <Actions>
            <Ghost type="button" onClick={() => { setForm(null); setEditingId(null); }}>Cancel</Ghost>
            <Primary type="submit">{editingId ? "Save changes" : "Create target"}</Primary>
          </Actions>
        </Panel>
      ) : (
        <Row style={{ marginBottom: 16, justifyContent: "space-between" }}>
          <Primary onClick={() => setForm(emptyTarget())}>+ New target</Primary>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active targets</option>
            <option value="closed">Closed targets</option>
            <option value="">All targets</option>
          </Select>
        </Row>
      )}

      <Panel>
        <PanelTitle>Target vs achieved</PanelTitle>
        <TableWrap>
          <Table>
            <thead><tr><Th>Staff</Th><Th>Target</Th><Th>Period</Th><Th $r>Target</Th><Th $r>Achieved</Th><Th style={{ minWidth: 160 }}>Progress</Th><Th>Milestones</Th><Th /></tr></thead>
            <tbody>
              {list.map((t) => (
                <tr key={t._id}>
                  <Td><b>{t.staff?.name || "—"}</b></Td>
                  <Td>{t.title || METRIC[t.metric]}<br /><Muted>{METRIC[t.metric]}</Muted></Td>
                  <Td>{fmtDate(t.startDate)} – {fmtDate(t.endDate)}</Td>
                  <Td $r>{inr(t.targetAmount)}</Td>
                  <Td $r>{inr(t.achieved)}</Td>
                  <Td><Progress value={t.percentAchieved} /></Td>
                  <Td>
                    <Chips>
                      {t.milestones.map((m) => (
                        <MsChip key={m._id} $state={m.reached ? "done" : m.missed ? "missed" : "open"}
                          title={`${inr(m.amount)}${m.dueDate ? ` by ${fmtDate(m.dueDate)}` : ""} · ${m.bonusPoints} pts${m.awardedPoints ? ` · ${m.awardedPoints} given` : ""}`}>
                          {m.reached ? "✓ " : m.missed ? "✗ " : ""}{m.label}
                        </MsChip>
                      ))}
                    </Chips>
                  </Td>
                  <Td $r style={{ whiteSpace: "nowrap" }}>
                    {t.status === "active" ? (
                      <>
                        <SmallBtn onClick={() => edit(t)}>Edit</SmallBtn>
                        <SmallBtn onClick={() => act(t, "close")}>Close</SmallBtn>
                        {!t.locked && <SmallBtn onClick={() => act(t, "delete")}>Delete</SmallBtn>}
                      </>
                    ) : (
                      <SmallBtn onClick={() => act(t, "reopen")}>Reopen</SmallBtn>
                    )}
                  </Td>
                </tr>
              ))}
              {!list.length && <tr><Td colSpan={8}><Muted>No targets yet.</Muted></Td></tr>}
            </tbody>
          </Table>
        </TableWrap>
      </Panel>
    </>
  );
};

export const Progress = ({ value }) => {
  const v = Math.max(0, value || 0);
  return (
    <ProgressWrap>
      <ProgressBar style={{ width: `${Math.min(100, v)}%` }} $over={v >= 100} />
      <ProgressText>{v.toFixed(0)}%</ProgressText>
    </ProgressWrap>
  );
};

// ═══════════════════════════ REWARDS ═════════════════════════════════════
export const FILE_BASE = "https://backend.laxmilube.in/";
export const imgUrl = (p) => (p ? FILE_BASE + String(p).replace(/\\/g, "/").replace(/^\/+/, "") : "");
const MAX_PHOTOS = 6;
const MAX_PHOTO_MB = 5;
const emptyReward = { name: "", description: "", details: "", terms: "", type: "gift", pointsCost: "", cashValue: "", stock: "", active: true, images: [] };
export const REWARD_TYPES = { cash: "Cash bonus", voucher: "Voucher", gift: "Gift item", leave: "Paid leave", other: "Other" };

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
            <Field><Label>Name</Label><Input value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={100} /></Field>
            <Field>
              <Label>Type</Label>
              <Select value={form.type} onChange={(e) => set("type", e.target.value)}>
                {Object.entries(REWARD_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field><Label>Points cost</Label><Input type="number" min="1" value={form.pointsCost} onChange={(e) => set("pointsCost", e.target.value)} required /></Field>
            {form.type === "cash" && (
              <Field><Label>Cash amount (₹)</Label><Input type="number" min="1" value={form.cashValue} onChange={(e) => set("cashValue", e.target.value)} required /></Field>
            )}
            <Field><Label>Stock (blank = unlimited)</Label><Input type="number" min="0" value={form.stock ?? ""} onChange={(e) => set("stock", e.target.value)} /></Field>
          </Grid>
          <Field>
            <Label>Short description (shown on the card)</Label>
            <Input value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={200} placeholder="e.g. Boat Airdopes 141, black" />
          </Field>
          <Field>
            <Label>Full details</Label>
            <TextArea rows={4} value={form.details} onChange={(e) => set("details", e.target.value)} maxLength={3000}
              placeholder="Brand, model, size, colour, what's in the box, how it will be given…" />
          </Field>
          <Field>
            <Label>Terms & conditions</Label>
            <TextArea rows={3} value={form.terms} onChange={(e) => set("terms", e.target.value)} maxLength={2000}
              placeholder="e.g. Delivered within 7 days of approval. Voucher valid for 6 months." />
          </Field>

          <Field>
            <Label>Photos ({photoCount}/{MAX_PHOTOS}) — the first photo is the cover</Label>
            <Photos>
              {keep.map((p, i) => (
                <Thumb key={p}>
                  <img src={imgUrl(p)} alt="" />
                  {i === 0 && <CoverTag>Cover</CoverTag>}
                  <ThumbActions>
                    {i !== 0 && <button type="button" onClick={() => makeCover(p)}>Cover</button>}
                    <button type="button" onClick={() => setKeep((k) => k.filter((x) => x !== p))}>Remove</button>
                  </ThumbActions>
                </Thumb>
              ))}
              {files.map((f, i) => (
                <Thumb key={f.url}>
                  <img src={f.url} alt="" />
                  {keep.length === 0 && i === 0 && <CoverTag>Cover</CoverTag>}
                  <NewTag>New</NewTag>
                  <ThumbActions>
                    <button type="button" onClick={() => { URL.revokeObjectURL(f.url); setFiles((cur) => cur.filter((x) => x !== f)); }}>Remove</button>
                  </ThumbActions>
                </Thumb>
              ))}
              {photoCount < MAX_PHOTOS && (
                <AddPhoto>
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={addFiles} />
                  <span>+ Add photos</span>
                  <small>JPG, PNG, WEBP · max {MAX_PHOTO_MB} MB each</small>
                </AddPhoto>
              )}
            </Photos>
          </Field>

          <Check>
            <input type="checkbox" checked={!!form.active} onChange={(e) => set("active", e.target.checked)} />
            Show this reward to staff
          </Check>
          <Actions>
            <Ghost type="button" onClick={() => setForm(null)}>Cancel</Ghost>
            <Primary type="submit" disabled={saving}>{saving ? "Uploading…" : "Save reward"}</Primary>
          </Actions>
        </Panel>
      ) : (
        <Row style={{ marginBottom: 16 }}><Primary onClick={() => open(null)}>+ New reward</Primary></Row>
      )}
      <Panel>
        <PanelTitle>Catalog</PanelTitle>
        <TableWrap>
          <Table>
            <thead><tr><Th /><Th>Reward</Th><Th>Type</Th><Th $r>Points</Th><Th $r>Value</Th><Th $r>Stock</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r._id} style={{ opacity: r.active ? 1 : 0.55 }}>
                  <Td style={{ width: 64 }}>
                    {r.images?.[0] ? <SmallImg src={imgUrl(r.images[0])} alt="" /> : <NoImg>No photo</NoImg>}
                  </Td>
                  <Td>
                    <b>{r.name}</b>{r.description && <><br /><Muted>{r.description}</Muted></>}
                    {r.images?.length > 1 && <><br /><Muted>{r.images.length} photos</Muted></>}
                  </Td>
                  <Td>{REWARD_TYPES[r.type]}</Td>
                  <Td $r>{pts(r.pointsCost)}</Td>
                  <Td $r>{r.type === "cash" ? inr(r.cashValue) : "—"}</Td>
                  <Td $r>{r.stock == null ? "∞" : r.stock}</Td>
                  <Td>{r.active ? "Active" : "Hidden"}</Td>
                  <Td $r style={{ whiteSpace: "nowrap" }}>
                    <SmallBtn onClick={() => { open(r); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</SmallBtn>
                    <SmallBtn onClick={() => toggle(r)}>{r.active ? "Hide" : "Show"}</SmallBtn>
                  </Td>
                </tr>
              ))}
              {!list.length && <tr><Td colSpan={8}><Muted>No rewards yet. Add a few, with photos, so staff have something to aim for.</Muted></Td></tr>}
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
      adminNote = window.prompt("Reason for rejecting (staff will see this):");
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
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          {["Pending", "Approved", "Fulfilled", "Rejected", "Cancelled", ""].map((s) => (
            <option key={s} value={s}>{s || "All"}</option>
          ))}
        </Select>
      </PanelHead>
      <Note>
        Points are held when staff request a reward and returned if you reject it. Cash rewards set to "Add to salary"
        are added to the next salary record you create for that person and marked fulfilled when that salary is Paid.
      </Note>
      <TableWrap>
        <Table>
          <thead><tr><Th>Requested</Th><Th>Staff</Th><Th>Reward</Th><Th $r>Points</Th><Th>Status</Th><Th>Payout</Th><Th /></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r._id}>
                <Td>{fmtDateTime(r.createdAt)}</Td>
                <Td><b>{r.staffName}</b></Td>
                <Td>
                  {r.rewardImage && <SmallImg src={imgUrl(r.rewardImage)} alt="" style={{ float: "left", marginRight: 8 }} />}
                  {r.rewardName}{r.rewardType === "cash" && ` (${inr(r.cashValue)})`}
                  {r.staffNote && <><br /><Muted>“{r.staffNote}”</Muted></>}
                  {r.adminNote && <><br /><Muted>Admin: {r.adminNote}</Muted></>}
                </Td>
                <Td $r>{pts(r.pointsCost)}</Td>
                <Td><StatusTag $s={r.status}>{r.status}</StatusTag></Td>
                <Td>
                  {r.rewardType !== "cash" ? "—" : r.status === "Pending" ? (
                    <Select value={payout[r._id] || r.payoutVia || "salary"} onChange={(e) => setPayout({ ...payout, [r._id]: e.target.value })}>
                      <option value="salary">Add to salary</option>
                      <option value="direct">Pay directly</option>
                    </Select>
                  ) : r.payoutVia === "salary" ? (r.salary ? "In salary" : "Next salary") : "Direct"}
                </Td>
                <Td $r style={{ whiteSpace: "nowrap" }}>
                  {r.status === "Pending" && (
                    <>
                      <SmallBtn $primary onClick={() => act(r, "approve")}>Approve</SmallBtn>
                      <SmallBtn onClick={() => act(r, "reject")}>Reject</SmallBtn>
                    </>
                  )}
                  {r.status === "Approved" && !(r.rewardType === "cash" && r.payoutVia === "salary") && (
                    <SmallBtn $primary onClick={() => act(r, "fulfill")}>Mark given</SmallBtn>
                  )}
                  {r.status === "Approved" && !r.salary && <SmallBtn onClick={() => act(r, "reject")}>Reject</SmallBtn>}
                </Td>
              </tr>
            ))}
            {!list.length && <tr><Td colSpan={7}><Muted>Nothing here.</Muted></Td></tr>}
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
  if (!s) return <Muted>Loading…</Muted>;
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
          <Label>Points per ₹1,000 of approved orders</Label>
          <Input type="number" min="0" step="0.1" value={s.orderPointsPer1000} onChange={(e) => set("orderPointsPer1000", e.target.value)} />
        </Field>
        <Field>
          <Label>Points per ₹1,000 collected</Label>
          <Input type="number" min="0" step="0.1" value={s.collectionPointsPer1000} onChange={(e) => set("collectionPointsPer1000", e.target.value)} />
        </Field>
        <Field>
          <Label>Value of 1 point (₹)</Label>
          <Input type="number" min="0" step="0.01" value={s.pointValueRupees} onChange={(e) => set("pointValueRupees", e.target.value)} />
        </Field>
        <Field>
          <Label>Points expire after (months, 0 = never)</Label>
          <Input type="number" min="0" value={s.expiryMonths} onChange={(e) => set("expiryMonths", e.target.value)} />
        </Field>
        <Field>
          <Label>Minimum balance to redeem</Label>
          <Input type="number" min="0" value={s.minRedeemPoints} onChange={(e) => set("minRedeemPoints", e.target.value)} />
        </Field>
        <Field>
          <Label>Count activity from</Label>
          <Input type="date" value={s.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </Field>
      </Grid>
      <Check>
        <input type="checkbox" checked={s.collectionsRequireVerification} onChange={(e) => set("collectionsRequireVerification", e.target.checked)} />
        Collections earn points only after they are verified (recommended)
      </Check>
      <Check>
        <input type="checkbox" checked={s.enabled} onChange={(e) => set("enabled", e.target.checked)} />
        Rewards programme is running (untick to pause earning and redeeming)
      </Check>

      <Field style={{ marginTop: 16 }}>
        <Label>Staff taking part (untick to exclude)</Label>
        <Chips>
          {staff.map((u) => {
            const out = s.excludedStaff.includes(u._id);
            return (
              <Chip key={u._id} type="button" $on={!out}
                onClick={() => set("excludedStaff", out ? s.excludedStaff.filter((x) => x !== u._id) : [...s.excludedStaff, u._id])}>
                {u.name}
              </Chip>
            );
          })}
        </Chips>
      </Field>
      <Note>
        Points are calculated from approved orders and collections each month. If an order is later cancelled or a
        collection is edited, deleted or marked not verified, the points are adjusted automatically. Changing the rates
        or the start date recalculates everyone's points from that date.
      </Note>
      <Actions><Primary type="submit">Save rules</Primary></Actions>
    </Panel>
  );
};

// ═══════════════════════════ SHARED UI ═══════════════════════════════════
const Modal = ({ title, onClose, children, wide }) => (
  <Backdrop onClick={onClose}>
    <ModalBox $wide={wide} onClick={(e) => e.stopPropagation()}>
      <PanelHead>
        <PanelTitle>{title}</PanelTitle>
        <Ghost onClick={onClose}>Close</Ghost>
      </PanelHead>
      {children}
    </ModalBox>
  </Backdrop>
);

const Container = styled.div`padding: 24px; max-width: 1300px; margin: 0 auto; @media (max-width: 768px) { padding: 72px 12px 24px; }`;
const Header = styled.div`margin-bottom: 16px;`;
const Title = styled.h1`margin: 0; font-size: 1.6rem; color: var(--nb-ink);`;
const Sub = styled.p`margin: 4px 0 0; color: var(--nb-text-secondary);`;
const Tabs = styled.div`display: flex; gap: 4px; border-bottom: 1px solid var(--nb-border); margin-bottom: 20px; overflow-x: auto;`;
const TabBtn = styled.button`
  background: none; border: none; padding: 10px 14px; cursor: pointer; white-space: nowrap; font-weight: 600;
  color: ${(p) => (p.$active ? "var(--nb-blue)" : "var(--nb-text-secondary)")};
  border-bottom: 2px solid ${(p) => (p.$active ? "var(--nb-blue)" : "transparent")};
`;
const Badge = styled.span`margin-left: 6px; background: #dc2626; color: #fff; border-radius: 10px; padding: 1px 7px; font-size: 0.75rem;`;
const Cards = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 20px;`;
const Card = styled.div`background: var(--nb-cream); border: 1px solid var(--nb-border); border-radius: var(--nb-radius); padding: 16px;`;
const CardLabel = styled.div`color: var(--nb-text-secondary); font-size: 0.85rem;`;
const CardValue = styled.div`font-size: 1.6rem; font-weight: 700; color: var(--nb-ink); margin: 4px 0; font-variant-numeric: tabular-nums;`;
const CardHint = styled.div`color: var(--nb-text-secondary); font-size: 0.8rem;`;
const Panel = styled.div`background: var(--nb-cream); border: 1px solid var(--nb-border); border-radius: var(--nb-radius); padding: 18px; margin-bottom: 20px;`;
const PanelHead = styled.div`display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px;`;
const PanelTitle = styled.h3`margin: 0 0 8px; color: var(--nb-ink); font-size: 1.05rem;`;
const Row = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap;`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 16px;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px;`;
const Label = styled.label`font-size: 0.85rem; font-weight: 600; color: var(--nb-ink);`;
const Input = styled.input`padding: 8px 10px; border: 1px solid var(--nb-border); border-radius: var(--nb-radius-sm); font-size: 0.95rem; background: #fff; color: var(--nb-ink); width: 100%; box-sizing: border-box;`;
const Select = styled.select`padding: 8px 10px; border: 1px solid var(--nb-border); border-radius: var(--nb-radius-sm); background: #fff; color: var(--nb-ink);`;
const TextArea = styled.textarea`padding: 8px 10px; border: 1px solid var(--nb-border); border-radius: var(--nb-radius-sm); font-size: 0.95rem; font-family: inherit; background: #fff; color: var(--nb-ink); width: 100%; box-sizing: border-box; resize: vertical;`;
const Photos = styled.div`display: flex; gap: 10px; flex-wrap: wrap;`;
const Thumb = styled.div`
  position: relative; width: 120px; height: 120px; border-radius: 10px; overflow: hidden; border: 1px solid var(--nb-border); background: var(--nb-muted);
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
const ThumbActions = styled.div`
  position: absolute; left: 0; right: 0; bottom: 0; display: flex; gap: 4px; padding: 4px; background: rgba(0, 0, 0, 0.55);
  button { flex: 1; background: #fff; border: none; border-radius: 4px; font-size: 0.7rem; padding: 3px 0; cursor: pointer; }
`;
const CoverTag = styled.span`position: absolute; top: 4px; left: 4px; background: var(--nb-blue); color: #fff; font-size: 0.68rem; font-weight: 700; padding: 2px 6px; border-radius: 4px;`;
const NewTag = styled.span`position: absolute; top: 4px; right: 4px; background: #16a34a; color: #fff; font-size: 0.68rem; font-weight: 700; padding: 2px 6px; border-radius: 4px;`;
const AddPhoto = styled.label`
  position: relative; width: 120px; height: 120px; border-radius: 10px; border: 2px dashed var(--nb-border); display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 4px; cursor: pointer; color: var(--nb-blue); font-weight: 600; text-align: center; padding: 6px; box-sizing: border-box;
  small { color: var(--nb-text-secondary); font-weight: 400; font-size: 0.68rem; }
  input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  &:hover { border-color: var(--nb-blue); }
`;
const SmallImg = styled.img`width: 52px; height: 52px; object-fit: cover; border-radius: 8px; border: 1px solid var(--nb-border); display: block;`;
const NoImg = styled.div`width: 52px; height: 52px; border-radius: 8px; background: var(--nb-muted); color: var(--nb-text-secondary); font-size: 0.6rem; display: flex; align-items: center; justify-content: center; text-align: center;`;
const Check = styled.label`display: flex; gap: 8px; align-items: center; margin: 8px 0; color: var(--nb-ink);`;
const Primary = styled.button`background: var(--nb-blue); color: #fff; border: none; border-radius: var(--nb-radius-sm); padding: 9px 16px; font-weight: 600; cursor: pointer;`;
const Ghost = styled.button`background: #fff; color: var(--nb-ink); border: 1px solid var(--nb-border); border-radius: var(--nb-radius-sm); padding: 8px 14px; cursor: pointer;`;
const SmallBtn = styled.button`
  background: ${(p) => (p.$primary ? "var(--nb-blue)" : "#fff")}; color: ${(p) => (p.$primary ? "#fff" : "var(--nb-ink)")};
  border: 1px solid ${(p) => (p.$primary ? "var(--nb-blue)" : "var(--nb-border)")}; border-radius: 6px; padding: 5px 10px;
  font-size: 0.8rem; cursor: pointer; margin-left: 4px;
`;
const Actions = styled.div`display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px;`;
const TableWrap = styled.div`overflow-x: auto;`;
const Table = styled.table`width: 100%; border-collapse: collapse; font-size: 0.9rem;`;
const Th = styled.th`text-align: ${(p) => (p.$r ? "right" : "left")}; padding: 10px 8px; border-bottom: 1px solid var(--nb-border); color: var(--nb-text-secondary); font-weight: 600; white-space: nowrap;`;
const Td = styled.td`text-align: ${(p) => (p.$r ? "right" : "left")}; padding: 10px 8px; border-bottom: 1px solid var(--nb-border); color: var(--nb-ink); vertical-align: middle; font-variant-numeric: tabular-nums;`;
const Muted = styled.span`color: var(--nb-text-secondary); font-size: 0.85rem;`;
const Note = styled.p`color: var(--nb-text-secondary); font-size: 0.82rem; margin: 6px 0 12px;`;
const Delta = styled.span`color: ${(p) => (p.$up ? "#15803d" : "#b91c1c")}; font-weight: 600;`;
const TypeTag = styled.span`background: var(--nb-muted); border-radius: 4px; padding: 2px 6px; font-size: 0.75rem; text-transform: capitalize;`;
const Chips = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
const Chip = styled.button`
  border: 1px solid ${(p) => (p.$on ? "var(--nb-blue)" : "var(--nb-border)")}; background: ${(p) => (p.$on ? "var(--nb-blue)" : "#fff")};
  color: ${(p) => (p.$on ? "#fff" : "var(--nb-ink)")}; border-radius: 16px; padding: 5px 12px; cursor: pointer; font-size: 0.85rem;
`;
const MsChip = styled.span`
  border-radius: 12px; padding: 2px 8px; font-size: 0.75rem; white-space: nowrap;
  background: ${(p) => (p.$state === "done" ? "#dcfce7" : p.$state === "missed" ? "#fee2e2" : "var(--nb-muted)")};
  color: ${(p) => (p.$state === "done" ? "#166534" : p.$state === "missed" ? "#991b1b" : "var(--nb-text-secondary)")};
`;
const StatusTag = styled.span`
  border-radius: 12px; padding: 2px 8px; font-size: 0.78rem; font-weight: 600;
  background: ${(p) => ({ Pending: "#fef3c7", Approved: "#dbeafe", Fulfilled: "#dcfce7", Rejected: "#fee2e2" }[p.$s] || "var(--nb-muted)")};
  color: ${(p) => ({ Pending: "#92400e", Approved: "#1e40af", Fulfilled: "#166534", Rejected: "#991b1b" }[p.$s] || "var(--nb-text-secondary)")};
`;
const ProgressWrap = styled.div`position: relative; height: 18px; background: var(--nb-muted); border-radius: 9px; overflow: hidden;`;
const ProgressBar = styled.div`height: 100%; background: ${(p) => (p.$over ? "#16a34a" : "var(--nb-blue)")}; transition: width 0.3s;`;
const ProgressText = styled.span`position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 0.72rem; font-weight: 700; color: var(--nb-ink);`;
const Backdrop = styled.div`position: fixed; inset: 0; background: rgba(0, 0, 0, 0.45); display: flex; align-items: center; justify-content: center; z-index: 500; padding: 16px;`;
const ModalBox = styled.div`background: #fff; border-radius: var(--nb-radius); padding: 20px; width: 100%; max-width: ${(p) => (p.$wide ? "900px" : "460px")}; max-height: 85vh; overflow-y: auto;`;

export default GamificationAdmin;
