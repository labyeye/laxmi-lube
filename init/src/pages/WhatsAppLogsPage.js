import { useState, useEffect, useRef } from "react";
import styled, { keyframes } from "styled-components";
import axios from "axios";
import Layout from "../components/Layout";
import { LuSearch } from "react-icons/lu";
import { FaWhatsapp } from "react-icons/fa";

const API = "https://backend.laxmilube.in/api";
const getHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
});

const PAYMENT_LABELS = {
  Cash: "Cash",
  cheque: "Cheque",
  bank_transfer: "Bank Transfer",
  upi: "UPI",
};

const STATUS_META = {
  received: {
    ticks: "✓✓",
    tickColor: "#4fc3f7",
    label: "Received",
    dot: "#22c55e",
  },
  not_received: {
    ticks: "✗",
    tickColor: "#ef4444",
    label: "Not Received",
    dot: "#ef4444",
  },
  sent: { ticks: "✓✓", tickColor: "#aaa", label: "Sent", dot: "var(--nb-blue)" },
  pending: { ticks: "⏱", tickColor: "#aaa", label: "Pending", dot: "#f59e0b" },
  no_phone: {
    ticks: "—",
    tickColor: "#ccc",
    label: "No Phone",
    dot: "#9ca3af",
  },
};

function fmt(date) {
  if (!date) return "";
  const d = new Date(date);
  const now = new Date();
  const diff = now - d;
  if (diff < 86400000 && d.getDate() === now.getDate()) {
    return d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
  if (diff < 172800000) return "Yesterday";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function fmtFull(date) {
  if (!date) return "";
  const d = new Date(date);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function formatINR(n) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
}

export default function WhatsAppLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedRetailer, setSelectedRetailer] = useState(null);
  const [resending, setResending] = useState(null);
  const chatEndRef = useRef(null);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API}/collections/whatsapp-logs?limit=500`,
        { headers: getHeaders() },
      );
      setLogs(res.data);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedRetailer, logs]);

  // Collapse group collections into one logical message, then group by retailer
  const contacts = (() => {
    // First pass: merge entries that share a paymentGroupId into one message
    const groupSeen = {};
    const messages = [];
    logs.forEach((l) => {
      if (l.paymentGroupId) {
        if (groupSeen[l.paymentGroupId]) {
          // Accumulate into existing group entry
          const g = groupSeen[l.paymentGroupId];
          g.amount += l.amount;
          g.bills.push({ billNumber: l.billNumber, amount: l.amount });
          // Use the most "informative" status: received > not_received > sent > pending > no_phone
          const rank = {
            received: 5,
            not_received: 4,
            sent: 3,
            pending: 2,
            no_phone: 1,
          };
          if ((rank[l.whatsappStatus] || 0) > (rank[g.whatsappStatus] || 0)) {
            g.whatsappStatus = l.whatsappStatus;
            g.whatsappSentAt = l.whatsappSentAt;
            g.whatsappConfirmedAt = l.whatsappConfirmedAt;
            g.whatsappConfirmedBy = l.whatsappConfirmedBy;
          }
        } else {
          const g = {
            _id: l._id, // representative id (not used for resend)
            paymentGroupId: l.paymentGroupId,
            isGroup: true,
            bills: [{ billNumber: l.billNumber, amount: l.amount }],
            billNumber: l.billNumber, // updated after merge
            retailerName: l.retailerName,
            retailerPhone: l.retailerPhone,
            amount: l.amount,
            paymentMode: l.paymentMode,
            collectedBy: l.collectedBy,
            collectedOn: l.collectedOn,
            whatsappStatus: l.whatsappStatus,
            whatsappSentAt: l.whatsappSentAt,
            whatsappConfirmedAt: l.whatsappConfirmedAt,
            whatsappConfirmedBy: l.whatsappConfirmedBy,
          };
          groupSeen[l.paymentGroupId] = g;
          messages.push(g);
        }
      } else {
        messages.push({
          ...l,
          isGroup: false,
          bills: [{ billNumber: l.billNumber, amount: l.amount }],
        });
      }
    });

    // Second pass: group by retailer
    const map = {};
    messages.forEach((m) => {
      const key = m.retailerName;
      if (!map[key])
        map[key] = { retailerName: key, phone: m.retailerPhone, messages: [] };
      map[key].messages.push(m);
    });
    return Object.values(map).sort(
      (a, b) =>
        new Date(b.messages[0].collectedOn) -
        new Date(a.messages[0].collectedOn),
    );
  })();

  const filtered = contacts.filter((c) => {
    const matchSearch = c.retailerName
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchFilter =
      filter === "all" || c.messages.some((m) => m.whatsappStatus === filter);
    return matchSearch && matchFilter;
  });

  const activeContact = selectedRetailer
    ? contacts.find((c) => c.retailerName === selectedRetailer)
    : null;

  const handleResend = async (msg) => {
    const key = msg.paymentGroupId || msg._id;
    setResending(key);
    try {
      if (msg.isGroup && msg.paymentGroupId) {
        await axios.post(
          `${API}/collections/group/${msg.paymentGroupId}/send-whatsapp`,
          {},
          { headers: getHeaders() },
        );
      } else {
        await axios.post(
          `${API}/collections/${msg._id}/send-whatsapp`,
          {},
          { headers: getHeaders() },
        );
      }
      await fetchLogs();
    } catch {
      // silent
    } finally {
      setResending(null);
    }
  };

  return (
    <Layout>
      <WaRoot>
        {/* ── LEFT PANEL ── */}
        <LeftPanel>
          <WaHeader>
            <HeaderTitle>WhatsApp Logs</HeaderTitle>
            <HeaderActions>
              <FilterSelect
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setSelectedRetailer(null);
                }}
              >
                <option value="all">All</option>
                <option value="received">Received</option>
                <option value="not_received">Not Received</option>
                <option value="sent">Sent</option>
                <option value="pending">Pending</option>
                <option value="no_phone">No Phone</option>
              </FilterSelect>
            </HeaderActions>
          </WaHeader>

          <SearchBar>
            <SearchIcon><LuSearch /></SearchIcon>
            <SearchInput
              placeholder="Search retailer…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </SearchBar>

          <ContactList>
            {loading ? (
              <LoadingWrap>
                <Spinner />
              </LoadingWrap>
            ) : filtered.length === 0 ? (
              <EmptyContacts>No contacts found</EmptyContacts>
            ) : (
              filtered.map((c) => {
                const last = c.messages[0];
                const sm =
                  STATUS_META[last.whatsappStatus] || STATUS_META.pending;
                const isActive = selectedRetailer === c.retailerName;
                const unreadCount = c.messages.filter(
                  (m) => m.whatsappStatus === "not_received",
                ).length;
                return (
                  <ContactItem
                    key={c.retailerName}
                    active={isActive}
                    onClick={() => setSelectedRetailer(c.retailerName)}
                  >
                    <Avatar>{c.retailerName.charAt(0).toUpperCase()}</Avatar>
                    <ContactInfo>
                      <ContactRow>
                        <ContactName>{c.retailerName}</ContactName>
                        <ContactTime>{fmt(last.collectedOn)}</ContactTime>
                      </ContactRow>
                      <ContactRow>
                        <ContactPreview>
                          <Ticks color={sm.tickColor}>{sm.ticks}</Ticks>{" "}
                          {formatINR(last.amount)}
                          {last.isGroup && last.bills?.length > 1
                            ? ` · ${last.bills.length} bills`
                            : ` · Bill #${last.billNumber}`}
                        </ContactPreview>
                        <StatusRow>
                          <StatusDot color={sm.dot} />
                          {unreadCount > 0 && (
                            <UnreadBadge>{unreadCount}</UnreadBadge>
                          )}
                        </StatusRow>
                      </ContactRow>
                    </ContactInfo>
                  </ContactItem>
                );
              })
            )}
          </ContactList>
        </LeftPanel>

        {/* ── RIGHT PANEL ── */}
        <RightPanel>
          {!activeContact ? (
            <EmptyChat>
              <EmptyChatIcon><FaWhatsapp /></EmptyChatIcon>
              <EmptyChatTitle>WhatsApp Receipt Logs</EmptyChatTitle>
              <EmptyChatSub>
                Select a retailer to view message history
              </EmptyChatSub>
            </EmptyChat>
          ) : (
            <>
              {/* Chat header */}
              <ChatHeader>
                <ChatAvatar>
                  {activeContact.retailerName.charAt(0).toUpperCase()}
                </ChatAvatar>
                <ChatHeaderInfo>
                  <ChatName>{activeContact.retailerName}</ChatName>
                  <ChatSub>
                    {activeContact.phone
                      ? `+91 ${activeContact.phone}`
                      : "No phone number"}
                  </ChatSub>
                </ChatHeaderInfo>
                <MsgCount>
                  {activeContact.messages.length} message
                  {activeContact.messages.length !== 1 ? "s" : ""}
                </MsgCount>
              </ChatHeader>

              {/* Messages */}
              <ChatBody>
                <WaWallpaper />
                {[...activeContact.messages].reverse().map((msg) => {
                  const sm =
                    STATUS_META[msg.whatsappStatus] || STATUS_META.pending;
                  const resendKey = msg.paymentGroupId || msg._id;
                  const isGroup = msg.isGroup && msg.bills?.length > 1;
                  return (
                    <BubbleWrap key={resendKey}>
                      <Bubble>
                        <BubbleHeader>
                          {isGroup
                            ? `Group Receipt — ${msg.bills.length} Bills`
                            : `Receipt — Bill #${msg.billNumber}`}
                        </BubbleHeader>
                        <BubbleBody>
                          {isGroup ? (
                            <>
                              <BillsList>
                                {msg.bills.map((b, i) => (
                                  <BillLine key={i}>
                                    <span>#{b.billNumber}</span>
                                    <span>{formatINR(b.amount)}</span>
                                  </BillLine>
                                ))}
                              </BillsList>
                              <BubbleDivider />
                            </>
                          ) : null}
                          <BubbleRow>
                            <BubbleLabel>Total Amount</BubbleLabel>
                            <BubbleVal bold>{formatINR(msg.amount)}</BubbleVal>
                          </BubbleRow>
                          <BubbleRow>
                            <BubbleLabel>Mode</BubbleLabel>
                            <BubbleVal>
                              {PAYMENT_LABELS[msg.paymentMode] ||
                                msg.paymentMode}
                            </BubbleVal>
                          </BubbleRow>
                          <BubbleRow>
                            <BubbleLabel>Collected By</BubbleLabel>
                            <BubbleVal>{msg.collectedBy}</BubbleVal>
                          </BubbleRow>
                          <BubbleRow>
                            <BubbleLabel>Date</BubbleLabel>
                            <BubbleVal>{fmtFull(msg.collectedOn)}</BubbleVal>
                          </BubbleRow>
                        </BubbleBody>

                        {msg.whatsappConfirmedAt && (
                          <ConfirmedNote status={msg.whatsappStatus}>
                            {msg.whatsappStatus === "received"
                              ? "Retailer confirmed receipt"
                              : "Retailer reported not received"}
                            {" · "}
                            {fmtFull(msg.whatsappConfirmedAt)}
                          </ConfirmedNote>
                        )}

                        <BubbleFooter>
                          <BubbleTime>{fmt(msg.collectedOn)}</BubbleTime>
                          <TickStatus color={sm.tickColor} title={sm.label}>
                            {sm.ticks}
                          </TickStatus>
                        </BubbleFooter>

                        {(msg.whatsappStatus === "pending" ||
                          msg.whatsappStatus === "no_phone" ||
                          msg.whatsappStatus === "sent") && (
                          <ResendBtn
                            disabled={resending === resendKey}
                            onClick={() => handleResend(msg)}
                          >
                            {resending === resendKey ? "Sending…" : "↺ Resend"}
                          </ResendBtn>
                        )}
                      </Bubble>
                    </BubbleWrap>
                  );
                })}
                <div ref={chatEndRef} />
              </ChatBody>

              {/* Status legend */}
              <ChatLegend>
                {Object.entries(STATUS_META).map(([key, v]) => (
                  <LegendItem key={key}>
                    <Ticks color={v.tickColor}>{v.ticks}</Ticks>
                    <LegendLabel>{v.label}</LegendLabel>
                  </LegendItem>
                ))}
              </ChatLegend>
            </>
          )}
        </RightPanel>
      </WaRoot>
    </Layout>
  );
}

// ── Animations ────────────────────────────────────────────────────────────────
const spin = keyframes`to { transform: rotate(360deg); }`;

// ── Root layout ───────────────────────────────────────────────────────────────
const WaRoot = styled.div`
  display: flex;
  gap: 16px;
  height: calc(100vh - 190px);
  min-height: 420px;
  @media (max-width: 768px) {
    height: calc(100vh - 170px);
  }
`;

// ── Left panel ────────────────────────────────────────────────────────────────
const LeftPanel = styled.div`
  width: 360px;
  min-width: 280px;
  max-width: 380px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  @media (max-width: 640px) {
    width: 100%;
    max-width: 100%;
    display: ${(p) => (p.hide ? "none" : "flex")};
  }

  /* shared glass card */
  background: linear-gradient(160deg, rgba(255, 236, 190, 0.55), rgba(255, 250, 238, 0.62));
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const WaHeader = styled.div`
  border-bottom: 1px solid var(--nb-border);
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
`;

const HeaderTitle = styled.h2`
  color: var(--nb-ink);
  font-size: 1.05rem;
  font-weight: 600;
  margin: 0;
`;

const HeaderActions = styled.div`
  display: flex;
  gap: 8px;
`;

const FilterSelect = styled.select`
  color: var(--nb-ink);
  border: 1px solid var(--nb-border);
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 0.8rem;
  cursor: pointer;
  option {
    color: #111;
    background: #fff;
  }
`;

const SearchBar = styled.div`
  display: flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid var(--nb-border);
  margin: 8px 12px;
  border-radius: 999px;
  padding: 6px 12px;
  gap: 8px;
`;

const SearchIcon = styled.span`
  font-size: 0.9rem;
  color: #667781;
`;

const SearchInput = styled.input`
  border: none;
  background: none;
  outline: none;
  flex: 1;
  font-size: 0.9rem;
  color: #111;
  &::placeholder {
    color: #aaa;
  }
`;

const ContactList = styled.div`
  flex: 1;
  overflow-y: auto;
  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: #ccc;
    border-radius: 4px;
  }
`;

const ContactItem = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  cursor: pointer;
  border-bottom: 1px solid var(--nb-border);
  background: ${(p) => (p.active ? "rgba(255, 255, 255, 0.55)" : "transparent")};
  transition: background 0.15s;
  &:hover {
    background: ${(p) => (p.active ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 255, 255, 0.3)")};
  }
`;

const Avatar = styled.div`
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--nb-blue);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.2rem;
  font-weight: 700;
  flex-shrink: 0;
`;

const ContactInfo = styled.div`
  flex: 1;
  overflow: hidden;
`;

const ContactRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
`;

const ContactName = styled.span`
  font-size: 0.92rem;
  font-weight: 600;
  color: #111;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const ContactTime = styled.span`
  font-size: 0.72rem;
  color: #667781;
  white-space: nowrap;
`;

const ContactPreview = styled.span`
  font-size: 0.78rem;
  color: #667781;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
`;

const StatusRow = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
`;

const StatusDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(p) => p.color};
`;

const UnreadBadge = styled.span`
  background: #25d366;
  color: #fff;
  border-radius: 50%;
  min-width: 18px;
  height: 18px;
  font-size: 0.7rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
`;

const Ticks = styled.span`
  color: ${(p) => p.color || "#aaa"};
  font-size: 0.8rem;
  font-weight: 700;
`;

// ── Right panel ───────────────────────────────────────────────────────────────
const RightPanel = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;

  /* shared glass card */
  background: linear-gradient(160deg, rgba(255, 236, 190, 0.55), rgba(255, 250, 238, 0.62));
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const EmptyChat = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #667781;
`;

const EmptyChatIcon = styled.div`
  font-size: 4rem;
`;
const EmptyChatTitle = styled.h3`
  margin: 0;
  font-size: 1.2rem;
  color: #41525d;
`;
const EmptyChatSub = styled.p`
  margin: 0;
  font-size: 0.88rem;
`;

const ChatHeader = styled.div`
  background: rgba(255, 255, 255, 0.2);
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--nb-border);
  min-height: 56px;
  z-index: 2;
`;

const ChatAvatar = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--nb-blue);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  font-weight: 700;
  flex-shrink: 0;
`;

const ChatHeaderInfo = styled.div`
  flex: 1;
`;
const ChatName = styled.div`
  font-size: 0.95rem;
  font-weight: 600;
  color: #111;
`;
const ChatSub = styled.div`
  font-size: 0.78rem;
  color: #667781;
`;
const MsgCount = styled.div`
  font-size: 0.75rem;
  color: #667781;
  background: rgba(255, 255, 255, 0.5);
  padding: 2px 8px;
  border-radius: 10px;
`;

const WaWallpaper = styled.div`
  display: none;
  position: absolute;
  inset: 0;
  background-color: #eae6df;
  background-image: url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23c9c3bb' fill-opacity='0.25'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
  opacity: 0.5;
  z-index: 0;
`;

const ChatBody = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 16px 8%;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: #ccc;
    border-radius: 4px;
  }
`;

const BubbleWrap = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const Bubble = styled.div`
  background: rgba(255, 255, 255, 0.7);
  border-radius: 12px 0 12px 12px;
  max-width: 460px;
  width: 100%;
  box-shadow: 0 4px 14px rgba(120, 82, 12, 0.12);
  padding: 10px 12px 6px;
  position: relative;
`;

const BubbleHeader = styled.div`
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--nb-blue);
  margin-bottom: 8px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  padding-bottom: 6px;
`;

const BubbleBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
`;

const BubbleRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: baseline;
`;
const BubbleLabel = styled.span`
  font-size: 0.72rem;
  color: #667781;
  min-width: 90px;
`;
const BubbleVal = styled.span`
  font-size: 0.82rem;
  color: #111;
  font-weight: ${(p) => (p.bold ? "700" : "400")};
`;

const BillsList = styled.div`
  background: rgba(0, 0, 0, 0.04);
  border-radius: 6px;
  padding: 6px 8px;
  margin-bottom: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
`;

const BillLine = styled.div`
  display: flex;
  justify-content: space-between;
  font-size: 0.78rem;
  color: #334155;
`;

const BubbleDivider = styled.div`
  height: 1px;
  background: rgba(0, 0, 0, 0.08);
  margin: 4px 0 8px;
`;

const ConfirmedNote = styled.div`
  font-size: 0.72rem;
  padding: 4px 8px;
  border-radius: 6px;
  margin-bottom: 4px;
  background: ${(p) =>
    p.status === "received" ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.1)"};
  color: ${(p) => (p.status === "received" ? "#15803d" : "#991b1b")};
`;

const BubbleFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 2px;
`;

const BubbleTime = styled.span`
  font-size: 0.68rem;
  color: #667781;
`;

const TickStatus = styled.span`
  font-size: 0.82rem;
  font-weight: 700;
  color: ${(p) => p.color};
`;

const ResendBtn = styled.button`
  display: block;
  width: 100%;
  margin-top: 6px;
  padding: 4px;
  background: none;
  border: 1px solid #128c7e;
  border-radius: 6px;
  color: #128c7e;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) {
    background: rgba(18, 140, 126, 0.08);
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* shared action button */
  white-space: nowrap;
  border-radius: 999px;
  font-weight: 500;
  box-shadow: none;
  transform: none;
  background: rgba(255, 255, 255, 0.6);
  color: var(--nb-ink);
  border: 1px solid var(--nb-border);
  svg {
    color: inherit;
  }
  &:hover:not(:disabled) {
    background: #fff;
    color: var(--nb-ink);
    transform: none;
    box-shadow: none;
  }
  &:disabled {
    opacity: 0.5;
  }
`;

const ChatLegend = styled.div`
  display: flex;
  gap: 16px;
  padding: 8px 16px;
  background: rgba(255, 255, 255, 0.2);
  border-top: 1px solid var(--nb-border);
  flex-wrap: wrap;
  z-index: 2;
`;

const LegendItem = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`;
const LegendLabel = styled.span`
  font-size: 0.72rem;
  color: #667781;
`;

const LoadingWrap = styled.div`
  display: flex;
  justify-content: center;
  padding: 40px;
`;
const EmptyContacts = styled.div`
  padding: 40px 16px;
  text-align: center;
  color: #aaa;
  font-size: 0.88rem;
`;

const Spinner = styled.div`
  width: 28px;
  height: 28px;
  border: 3px solid #e9edef;
  border-top-color: var(--nb-blue);
  border-radius: 50%;
  animation: ${spin} 0.7s linear infinite;
`;
