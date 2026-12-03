import React, { useState, useEffect } from "react";
import axios from "axios";
import styled from "styled-components";
import { fmtDate } from "../utils/dateFormat";
import {
  FaSearch,
  FaCalendarAlt,
  FaEye,
  FaMoneyBillWave,
  FaChevronDown,
  FaChevronRight,
  FaSearchPlus,
  FaCheckCircle,
} from "react-icons/fa";
import Layout from "../components/Layout";

const AdminApprovedCollections = () => {
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState(
    () => localStorage.getItem("adminApprColl_search") || "",
  );
  const [startDate, setStartDate] = useState(
    () => localStorage.getItem("adminApprColl_startDate") || "",
  );
  const [endDate, setEndDate] = useState(
    () => localStorage.getItem("adminApprColl_endDate") || "",
  );
  const [paymentModeFilter, setPaymentModeFilter] = useState(
    () => localStorage.getItem("adminApprColl_paymentFilter") || "",
  );
  const [viewGroup, setViewGroup] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [zoomImage, setZoomImage] = useState(null);

  const fetchCollections = async () => {
    try {
      setLoading(true);
      setError("");

      let url = "https://backend.laxmilube.in/api/collections";
      const params = new URLSearchParams();
      if (searchTerm) params.append("search", searchTerm);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);
      if (params.toString()) url += `?${params.toString()}`;

      const response = await axios.get(url, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      setCollections(response.data);
    } catch (err) {
      console.error("Error fetching collections:", err);
      setError("Failed to fetch approved collections. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCollections();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const formatDate = fmtDate;

  const formatCurrency = (amount) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);

  // Only show verified collections
  const filteredCollections = collections.filter((collection) => {
    if (collection.verificationStatus !== "verified") return false;
    const matchesSearch =
      !searchTerm ||
      collection.bill?.billNumber?.toString().includes(searchTerm) ||
      collection.bill?.retailer
        ?.toLowerCase()
        .includes(searchTerm.toLowerCase());
    const matchesPayment =
      !paymentModeFilter ||
      collection.paymentMode?.toLowerCase() === paymentModeFilter.toLowerCase();
    return matchesSearch && matchesPayment;
  });

  const groupedRows = [];
  const seenGroups = new Set();
  filteredCollections.forEach((c) => {
    if (c.paymentGroupId) {
      if (seenGroups.has(c.paymentGroupId)) return;
      seenGroups.add(c.paymentGroupId);
      const members = filteredCollections.filter(
        (x) => x.paymentGroupId === c.paymentGroupId,
      );
      groupedRows.push({ isGroup: true, key: c.paymentGroupId, members });
    } else {
      groupedRows.push({ isGroup: false, key: c._id, members: [c] });
    }
  });
  groupedRows.sort(
    (a, b) =>
      new Date(b.members[0].collectedOn) - new Date(a.members[0].collectedOn),
  );

  const toggleExpand = (key) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <Layout>
      <PageContainer>
        <Header>
          <TitleRow>
            <FaCheckCircle size={22} color="#15803d" />
            <h1>Approved Collections</h1>
          </TitleRow>
          <HeaderActions>
            <SearchBox>
              <FaSearch />
              <input
                type="text"
                placeholder="Search by bill # or retailer..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  localStorage.setItem("adminApprColl_search", e.target.value);
                }}
              />
            </SearchBox>
            <DateBox>
              <FaCalendarAlt />
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  localStorage.setItem(
                    "adminApprColl_startDate",
                    e.target.value,
                  );
                }}
              />
            </DateBox>
            <DateBox>
              <FaCalendarAlt />
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  localStorage.setItem("adminApprColl_endDate", e.target.value);
                }}
              />
            </DateBox>
            <RefreshBtn onClick={fetchCollections}>Apply</RefreshBtn>
          </HeaderActions>
        </Header>

        {loading ? (
          <LoadingIndicator>
            <Spinner />
            Loading approved collections...
          </LoadingIndicator>
        ) : error ? (
          <ErrorMessage>{error}</ErrorMessage>
        ) : groupedRows.length > 0 ? (
          <TableContainer>
            <DataTable>
              <thead>
                <tr>
                  <th></th>
                  <th>Bill #</th>
                  <th>Retailer</th>
                  <th>Amount</th>
                  <th>Payment Mode</th>
                  <th>Collected On</th>
                  <th>Collected By</th>
                  <th>Status</th>
                  <th></th>
                </tr>
                <tr>
                  <th></th>
                  <th></th>
                  <th></th>
                  <th></th>
                  <th>
                    <FilterSelect
                      value={paymentModeFilter}
                      onChange={(e) => {
                        setPaymentModeFilter(e.target.value);
                        localStorage.setItem(
                          "adminApprColl_paymentFilter",
                          e.target.value,
                        );
                      }}
                    >
                      <option value="">All Modes</option>
                      <option value="Cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="cheque">Cheque</option>
                    </FilterSelect>
                  </th>
                  <th></th>
                  <th></th>
                  <th></th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {groupedRows.map((row) => {
                  const first = row.members[0];
                  const totalAmount = row.members.reduce(
                    (sum, m) => sum + m.amountCollected,
                    0,
                  );
                  const billLabel = row.isGroup
                    ? `${row.members.length} bills`
                    : `#${first.bill?.billNumber}`;
                  const isExpanded = expandedGroups[row.key];

                  return (
                    <React.Fragment key={row.key}>
                      <tr>
                        <td>
                          {row.isGroup && (
                            <ExpandBtn onClick={() => toggleExpand(row.key)}>
                              {isExpanded ? (
                                <FaChevronDown />
                              ) : (
                                <FaChevronRight />
                              )}
                            </ExpandBtn>
                          )}
                        </td>
                        <td>{billLabel}</td>
                        <td>{first.bill?.retailer}</td>
                        <td>{formatCurrency(totalAmount)}</td>
                        <td>
                          <PaymentMode mode={first.paymentMode}>
                            {first.paymentMode}
                          </PaymentMode>
                        </td>
                        <td>{formatDate(first.collectedOn)}</td>
                        <td>{first.collectedBy?.name || "-"}</td>
                        <td>
                          <VerifiedBadge>
                            <FaCheckCircle size={11} /> Verified
                          </VerifiedBadge>
                        </td>
                        <td>
                          <EyeBtn
                            title="View details"
                            onClick={() => setViewGroup(row.members)}
                          >
                            <FaEye />
                          </EyeBtn>
                        </td>
                      </tr>
                      {row.isGroup &&
                        isExpanded &&
                        row.members.map((m) => (
                          <SubRow key={m._id}>
                            <td></td>
                            <td>#{m.bill?.billNumber}</td>
                            <td colSpan={2}>
                              {formatCurrency(m.amountCollected)}
                            </td>
                            <td colSpan={2}></td>
                            <td>
                              <VerifiedBadge>
                                <FaCheckCircle size={11} /> Verified
                              </VerifiedBadge>
                            </td>
                            <td>
                              <EyeBtn
                                title="View bill"
                                onClick={() => setViewGroup([m])}
                              >
                                <FaEye />
                              </EyeBtn>
                            </td>
                          </SubRow>
                        ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </DataTable>
          </TableContainer>
        ) : (
          <EmptyState>
            <FaMoneyBillWave size={40} />
            <p>No approved collections found</p>
            {(searchTerm || startDate || endDate || paymentModeFilter) && (
              <ClearFiltersBtn
                onClick={() => {
                  setSearchTerm("");
                  setStartDate("");
                  setEndDate("");
                  setPaymentModeFilter("");
                  localStorage.removeItem("adminApprColl_search");
                  localStorage.removeItem("adminApprColl_startDate");
                  localStorage.removeItem("adminApprColl_endDate");
                  localStorage.removeItem("adminApprColl_paymentFilter");
                  fetchCollections();
                }}
              >
                Clear all filters
              </ClearFiltersBtn>
            )}
          </EmptyState>
        )}
      </PageContainer>

      {viewGroup && (
        <ModalOverlay onClick={() => setViewGroup(null)}>
          <DetailModal onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <h3>
                Collection Details
                {viewGroup.length > 1 ? ` (${viewGroup.length} bills)` : ""}
              </h3>
              <CloseBtn onClick={() => setViewGroup(null)}>×</CloseBtn>
            </ModalHeader>
            <ModalBody>
              <DetailGrid>
                <DetailRow>
                  <DetailLabel>Retailer</DetailLabel>
                  <DetailValue>{viewGroup[0].bill?.retailer}</DetailValue>
                </DetailRow>
                <DetailRow>
                  <DetailLabel>Payment Mode</DetailLabel>
                  <DetailValue>
                    <PaymentMode mode={viewGroup[0].paymentMode}>
                      {viewGroup[0].paymentMode}
                    </PaymentMode>
                  </DetailValue>
                </DetailRow>
                <DetailRow>
                  <DetailLabel>Collected On</DetailLabel>
                  <DetailValue>
                    {formatDate(viewGroup[0].collectedOn)}
                  </DetailValue>
                </DetailRow>
                <DetailRow>
                  <DetailLabel>Collected By</DetailLabel>
                  <DetailValue>
                    {viewGroup[0].collectedBy?.name || "-"}
                  </DetailValue>
                </DetailRow>
                {viewGroup[0].remarks && (
                  <DetailRow>
                    <DetailLabel>Remarks</DetailLabel>
                    <DetailValue>{viewGroup[0].remarks}</DetailValue>
                  </DetailRow>
                )}
                {viewGroup[0].paymentDetails &&
                  Object.entries(viewGroup[0].paymentDetails).map(([k, v]) =>
                    v ? (
                      <DetailRow key={k}>
                        <DetailLabel>{k}</DetailLabel>
                        <DetailValue>{v}</DetailValue>
                      </DetailRow>
                    ) : null,
                  )}
              </DetailGrid>

              <BillsSection>
                <DetailLabel>
                  {viewGroup.length > 1 ? "Bills Adjusted" : "Bill"}
                </DetailLabel>
                {viewGroup.map((c) => (
                  <BillVerifyRow key={c._id}>
                    <BillInfo>
                      <strong>#{c.bill?.billNumber}</strong>{" "}
                      <span>{formatCurrency(c.amountCollected)}</span>
                      <VerifiedBadge>
                        <FaCheckCircle size={11} /> Verified
                      </VerifiedBadge>
                    </BillInfo>
                    {c.verificationRemarks && (
                      <SavedRemark>
                        Remark: "{c.verificationRemarks}"
                      </SavedRemark>
                    )}
                  </BillVerifyRow>
                ))}
              </BillsSection>

              {viewGroup[0].screenshotPath ? (
                <SSSection>
                  <DetailLabel>Payment Screenshot</DetailLabel>
                  <SSImageWrap
                    onClick={() =>
                      setZoomImage(
                        `https://backend.laxmilube.in/${viewGroup[0].screenshotPath.replace(/\\/g, "/")}`,
                      )
                    }
                  >
                    <SSImage
                      src={`https://backend.laxmilube.in/${viewGroup[0].screenshotPath.replace(/\\/g, "/")}`}
                      alt="Payment screenshot"
                    />
                    <ZoomHint>
                      <FaSearchPlus /> Click to zoom
                    </ZoomHint>
                  </SSImageWrap>
                </SSSection>
              ) : (
                <NoSS>No screenshot uploaded</NoSS>
              )}
            </ModalBody>
          </DetailModal>
        </ModalOverlay>
      )}

      {zoomImage && (
        <ZoomOverlay onClick={() => setZoomImage(null)}>
          <ZoomCloseBtn onClick={() => setZoomImage(null)}>×</ZoomCloseBtn>
          <ZoomedImage
            src={zoomImage}
            alt="Payment screenshot zoomed"
            onClick={(e) => e.stopPropagation()}
          />
        </ZoomOverlay>
      )}
    </Layout>
  );
};

const PageContainer = styled.div`
  width: 100%;
`;

const Header = styled.header`
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-bottom: 1.5rem;

  h1 {
    color: var(--nb-ink);
    font-size: 1.5rem;
    margin: 0;
    font-weight: 600;
  }

  @media (min-width: 768px) {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;

    h1 {
      font-size: 1.5rem;
    }
  }
`;

const TitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 0.6rem;
`;

const HeaderActions = styled.div`
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
`;

const SearchBox = styled.div`
  display: flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  padding: 0.5rem 1rem;
  box-shadow: var(--nb-shadow-md);

  input {
    border: none;
    outline: none;
    padding: 0.25rem 0.5rem;
    font-size: 0.9rem;
    width: 180px;
  }

  svg {
    color: var(--nb-border);
  }
`;

const DateBox = styled.div`
  display: flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  padding: 0.5rem 1rem;
  box-shadow: var(--nb-shadow-md);
  gap: 0.5rem;

  input {
    border: none;
    outline: none;
    font-size: 0.9rem;
  }

  svg {
    color: var(--nb-border);
  }
`;

const RefreshBtn = styled.button`
  padding: 0.5rem 1.2rem;
  border: none;
  border-radius: 8px;
  background: #15803d;
  color: var(--nb-white);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    opacity: 0.9;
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

const TableContainer = styled.div`
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  border-radius: 0.75rem;
  background: rgba(255, 255, 255, 0.14);
  box-shadow: var(--nb-shadow-md);

  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const DataTable = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
  min-width: 950px;

  th,
  td {
    padding: 0.85rem 1rem;
    text-align: left;
    border-bottom: 1px solid var(--nb-border);
  }

  th {
    color: var(--nb-ink);
    font-weight: 600;
    font-size: 0.75rem;
    white-space: nowrap;
    background: rgba(255, 255, 255, 0.14);
  }

  td {
    color: var(--nb-ink);
    white-space: nowrap;
  }

  tr:last-child td {
    border-bottom: none;
  }

  tr:hover {
    background: rgba(255, 255, 255, 0.14);
  }
`;

const FilterSelect = styled.select`
  border: 1px solid var(--nb-border);
  border-radius: 6px;
  padding: 3px 6px;
  font-size: 0.75rem;
  background: rgba(255, 255, 255, 0.14);
  color: var(--nb-ink);
  cursor: pointer;
`;

const SubRow = styled.tr`
  background: rgba(255, 255, 255, 0.14);
  font-size: 0.8rem;

  td {
    padding: 0.5rem 1rem;
  }
`;

const ExpandBtn = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  color: var(--nb-blue);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
`;

const PaymentMode = styled.span`
  display: inline-block;
  padding: 4px 12px;
  border-radius: 12px;
  font-size: 0.75rem;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.14);
  color: ${(props) =>
    props.mode === "Cash" ||
    props.mode === "upi" ||
    props.mode === "bank_transfer"
      ? "var(--nb-blue)"
      : "var(--nb-orange)"};
  text-transform: capitalize;
`;

const VerifiedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 10px;
  font-size: 0.72rem;
  font-weight: 600;
  background-color: #dcfce7;
  color: #15803d;
`;

const EyeBtn = styled.button`
  background: none;
  border: 1px solid var(--nb-border);
  border-radius: 6px;
  padding: 4px 8px;
  cursor: pointer;
  color: var(--nb-blue);
  font-size: 0.85rem;
  transition: background 0.15s;
  &:hover {
    background: var(--nb-muted);
  }
`;

const LoadingIndicator = styled.div`
  padding: 3rem;
  text-align: center;
  color: var(--nb-ink);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
`;

const Spinner = styled.div`
  width: 40px;
  height: 40px;
  border: 4px solid var(--nb-muted);
  border-radius: 50%;
  border-top-color: #15803d;
  animation: spin 1s ease-in-out infinite;

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`;

const ErrorMessage = styled.div`
  padding: 2rem;
  text-align: center;
  color: var(--nb-orange);
  background: rgba(255, 255, 255, 0.14);
  border-radius: 0.75rem;
  border: 1px solid var(--nb-border);
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  padding: 3rem;
  text-align: center;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 0.75rem;
  box-shadow: var(--nb-shadow-md);
  color: var(--nb-ink);
`;

const ModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;

  /* pop-up backdrop */
  background: rgba(20, 30, 50, 0.45);
  inset: 0;
  z-index: 1000;
  padding: 24px;
  box-sizing: border-box;
  animation: none;
`;

const DetailModal = styled.div`
  background: var(--nb-white);
  border-radius: 12px;
  width: 100%;
  max-width: 520px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);

  /* pop-up size */
  width: 100%;
  max-width: 520px;
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  box-sizing: border-box;
  background: #fffdf8;
  border-radius: 20px;
  animation: card-in 0.3s ease-out backwards;
`;

const ModalHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--nb-border);
  h3 {
    margin: 0;
    font-size: 1rem;
    color: var(--nb-ink);
  }
`;

const CloseBtn = styled.button`
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: var(--nb-ink);
  line-height: 1;
  padding: 0 4px;
`;

const ModalBody = styled.div`
  padding: 1.25rem;
`;

const DetailGrid = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin-bottom: 1.25rem;
`;

const DetailRow = styled.div`
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
`;

const DetailLabel = styled.span`
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--nb-text-secondary);
  min-width: 120px;
  text-transform: capitalize;
`;

const DetailValue = styled.span`
  font-size: 0.875rem;
  color: var(--nb-ink);
  flex: 1;
`;

const BillsSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  border-top: 1px solid var(--nb-border);
  padding-top: 1rem;
  margin-bottom: 1rem;

  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const BillVerifyRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid #bbf7d0;
  border-radius: 8px;
  background: #f0fdf4;
`;

const BillInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--nb-ink);

  span {
    color: var(--nb-text-secondary);
  }
`;

const SavedRemark = styled.div`
  font-size: 0.78rem;
  color: var(--nb-text-secondary);
  font-style: italic;
`;

const SSSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  border-top: 1px solid var(--nb-border);
  padding-top: 1rem;
`;

const SSImageWrap = styled.div`
  position: relative;
  cursor: zoom-in;

  &:hover > div {
    opacity: 1;
  }
`;

const SSImage = styled.img`
  width: 100%;
  max-height: 400px;
  object-fit: contain;
  border-radius: 8px;
  border: 1px solid var(--nb-border);
`;

const ZoomHint = styled.div`
  position: absolute;
  bottom: 8px;
  right: 8px;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 0.75rem;
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0.85;
  transition: opacity 0.15s;
`;

const NoSS = styled.p`
  font-size: 0.8rem;
  color: var(--nb-text-secondary);
  text-align: center;
  padding: 1rem 0;
  border-top: 1px solid var(--nb-border);
`;

const ZoomOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.9);
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  cursor: zoom-out;

  /* pop-up backdrop */
  inset: 0;
  z-index: 1000;
  padding: 24px;
  box-sizing: border-box;
  animation: none;
`;

const ZoomedImage = styled.img`
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 8px;
  cursor: default;
`;

const ClearFiltersBtn = styled.button`
  margin-top: 0.75rem;
  padding: 0.4rem 1rem;
  border: 1px solid var(--nb-border);
  border-radius: 6px;
  background: var(--nb-white);
  color: #15803d;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    background: var(--nb-muted);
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

const ZoomCloseBtn = styled.button`
  position: absolute;
  top: 1.5rem;
  right: 1.5rem;
  background: rgba(255, 255, 255, 0.15);
  border: none;
  color: #fff;
  font-size: 2rem;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;

  &:hover {
    background: rgba(255, 255, 255, 0.25);
  }
`;

export default AdminApprovedCollections;
