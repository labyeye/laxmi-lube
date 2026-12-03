import React, { useState, useEffect, useCallback } from "react";
import styled, { keyframes } from "styled-components";
import { fmtDate } from "../utils/dateFormat";
import { FaMoneyBillWave, FaClipboardList, FaTasks, FaExclamationTriangle, FaSync, FaMoneyCheckAlt, FaCheckCircle, FaCalendarDay, FaHistory } from "react-icons/fa";

import { AppShell, AppSidebar } from "../components/Layout";
import axios from "axios";
import CountUp from "../components/CountUp";

const API_BASE_URL = "https://backend.laxmilube.in/api";

const StaffDashboard = () => {
  const [dashboardData, setDashboardData] = useState({
    staffName: "",
    totalBillAmount: 0,
    totalCollectedToday: 0,
    totalBillsWithDue: 0,
    totalCompletedBills: 0,
    overdueBillsCount: 0,
    collectionsToday: [],
    collectionsHistory: [],
  });

  const [, setStaffInfo] = useState({
    name: "Loading...",
    role: "Collections",
  });
  const [, setCanVerifyCollections] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [, setSidebarCollapsed] = useState(false);
  

  const fetchUserInfo = useCallback(async () => {
    try {
      const token = localStorage.getItem("token");
      if (!token) throw new Error("Authentication token not found");

      const response = await axios.get(`${API_BASE_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      setStaffInfo({
        name: response.data.name || "Staff Member",
        role: response.data.role || "Collections",
      });
      setCanVerifyCollections(
        response.data.permissions?.collections?.verify === true,
      );
    } catch (err) {
      console.error("Failed to fetch user info:", err);
    }
  }, []);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const token = localStorage.getItem("token");
      if (!token) throw new Error("Authentication token not found");

      const response = await axios.get(`${API_BASE_URL}/staff/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      setDashboardData({
        staffName: response.data.staffName || "",
        totalBillAmount: response.data.totalBillAmount || 0,
        totalCollectedToday: response.data.totalCollectedToday || 0,
        totalBillsWithDue: response.data.totalBillsWithDue || 0,
        totalCompletedBills: response.data.totalCompletedBills || 0,
        overdueBillsCount: response.data.overdueBillsCount || 0,
        collectionsToday: response.data.collectionsToday || [],
        collectionsHistory: response.data.recentCollections || [],
      });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to fetch dashboard data",
      );
      console.error("Dashboard fetch error:", err);
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    fetchUserInfo();
    fetchDashboardData();
    if (window.innerWidth < 768) {
      setSidebarCollapsed(true);
    }
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarCollapsed(true);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, [fetchDashboardData, fetchUserInfo]);

  const handleRetry = () => {
    setRetrying(true);
    fetchDashboardData();
  };

  

  const formatDate = fmtDate;

  if (loading)
    return (
      <LoadingContainer>
        <Spinner />
        <p>Loading dashboard data...</p>
      </LoadingContainer>
    );

  return (
    <AppShell>
      <AppSidebar />

      <MainContent>
        <TopBar>
          <PageTitle>Dashboard</PageTitle>
          <HeaderActions>
            <RefreshButton onClick={handleRetry} disabled={retrying}>
              <FaSync className={retrying ? "spinning" : ""} />
              {retrying ? "Refreshing..." : "Refresh Data"}
            </RefreshButton>
          </HeaderActions>
        </TopBar>

        <ContentArea>
          {error ? (
            <ErrorAlert>
              <ErrorIcon />
              <ErrorMessage>{error}</ErrorMessage>
              <RetryButton onClick={handleRetry} disabled={retrying}>
                {retrying ? "Retrying..." : "Retry Now"}
              </RetryButton>
            </ErrorAlert>
          ) : (
            <>
              <StatsContainer>
                <StatCard>
                  <StatIcon color="var(--nb-blue)">
                    <FaMoneyBillWave />
                  </StatIcon>
                  <StatInfo>
                    <StatTitle>Total Bill Amount</StatTitle>
                    <StatValue><CountUp>
                      ₹{(dashboardData.totalBillAmount || 0).toLocaleString()}
                    </CountUp></StatValue>
                  </StatInfo>
                </StatCard>

                <StatCard>
                  <StatIcon color="var(--nb-blue)">
                    <FaClipboardList />
                  </StatIcon>
                  <StatInfo>
                    <StatTitle>Collected Today</StatTitle>
                    <StatValue><CountUp>
                      ₹
                      {(
                        dashboardData.totalCollectedToday || 0
                      ).toLocaleString()}
                    </CountUp></StatValue>
                  </StatInfo>
                </StatCard>

                <StatCard>
                  <StatIcon color="var(--nb-orange)">
                    <FaTasks />
                  </StatIcon>
                  <StatInfo>
                    <StatTitle>Bills With Due</StatTitle>
                    <StatValue><CountUp>{dashboardData.totalBillsWithDue}</CountUp></StatValue>
                  </StatInfo>
                </StatCard>

                <StatCard>
                  <StatIcon color="var(--nb-blue)">
                    <FaCheckCircle />
                  </StatIcon>
                  <StatInfo>
                    <StatTitle>Completed Bills</StatTitle>
                    <StatValue><CountUp>{dashboardData.totalCompletedBills}</CountUp></StatValue>
                  </StatInfo>
                </StatCard>
              </StatsContainer>
              <DashboardContent>
                <MainSection>
                  <SectionHeader>
                    <SectionTitle>Collections Assigned Today</SectionTitle>
                    <ViewAllLink>View All</ViewAllLink>
                  </SectionHeader>
                  {dashboardData.collectionsToday.length > 0 ? (
                    <CollectionsList>
                      {dashboardData.collectionsToday.map(
                        (collection, index) => (
                          <CollectionItem key={index}>
                            <CollectionIcon>
                              <FaCalendarDay />
                            </CollectionIcon>
                            <CollectionDetails>
                              <CollectionText>
                                <strong>Bill #{collection.billNumber}</strong> -{" "}
                                {collection.retailer}
                              </CollectionText>
                              <CollectionMeta>
                                <span>
                                  Amount: ₹{collection.amount.toLocaleString()}
                                </span>
                                <span>
                                  Due: {formatDate(collection.dueDate)}
                                </span>
                              </CollectionMeta>
                            </CollectionDetails>
                            <CollectionStatus status={collection.status}>
                              {collection.status}
                            </CollectionStatus>
                          </CollectionItem>
                        ),
                      )}
                    </CollectionsList>
                  ) : (
                    <EmptyState>
                      <FaMoneyCheckAlt size={48} />
                      <p>No collections assigned for today</p>
                    </EmptyState>
                  )}
                </MainSection>

                <SideSection>
                  <SectionHeader>
                    <SectionTitle>Recent Collections History</SectionTitle>
                    <ViewAllLink>View All</ViewAllLink>
                  </SectionHeader>
                  {dashboardData.collectionsHistory.length > 0 ? (
                    <HistoryList>
                      {dashboardData.collectionsHistory
                        .slice(0, 5)
                        .map((history, index) => (
                          <HistoryItem key={index}>
                            <HistoryIcon>
                              <FaHistory />
                            </HistoryIcon>
                            <HistoryDetails>
                              <HistoryText>
                                Collected ₹{history.amount.toLocaleString()}{" "}
                                from {history.retailer}
                              </HistoryText>
                              <HistoryMeta>
                                <span>Bill #{history.billNumber}</span>
                                <span>
                                  {formatDate(history.collectionDate)}
                                </span>
                              </HistoryMeta>
                            </HistoryDetails>
                          </HistoryItem>
                        ))}
                    </HistoryList>
                  ) : (
                    <EmptyState>
                      <FaHistory size={48} />
                      <p>No collection history available</p>
                    </EmptyState>
                  )}
                </SideSection>
              </DashboardContent>
            </>
          )}
        </ContentArea>
      </MainContent>
    </AppShell>
  );
};
const CollectionsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const CollectionItem = styled.div`
  display: flex;
  flex-direction: column;
  padding: 12px;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 6px;
  transition: all 0.3s;
  gap: 8px;

  &:hover {
    background: rgba(255, 255, 255, 0.14);
  }

  @media (min-width: 480px) {
    flex-direction: row;
    align-items: center;
    gap: 0;
  }
`;

const HistoryItem = styled.div`
  display: flex;
  flex-direction: column;
  padding: 12px;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 6px;
  transition: all 0.3s;
  gap: 8px;

  &:hover {
    background: rgba(255, 255, 255, 0.14);
  }

  @media (min-width: 480px) {
    flex-direction: row;
    align-items: center;
    gap: 0;
  }
`;

const CollectionIcon = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background-color: var(--nb-blue) 20;
  color: var(--nb-blue);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 15px;
  flex-shrink: 0;
`;

const CollectionDetails = styled.div`
  flex: 1;
`;

const CollectionText = styled.div`
  font-size: 0.9rem;
  color: var(--nb-ink);
  margin-bottom: 4px;
`;

const CollectionStatus = styled.div`
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 0.75rem;
  font-weight: 600;
  background-color: ${(props) =>
    props.status === "Completed"
      ? "var(--nb-blue)20"
      : props.status === "Pending"
        ? "var(--nb-orange)20"
        : "var(--nb-orange)20"};
  color: ${(props) =>
    props.status === "Completed"
      ? "var(--nb-blue)"
      : props.status === "Pending"
        ? "var(--nb-orange)"
        : "var(--nb-orange)"};
`;

const HistoryList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const HistoryIcon = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background-color: var(--nb-blue) 20;
  color: var(--nb-blue);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 15px;
  flex-shrink: 0;
`;

const HistoryDetails = styled.div`
  flex: 1;
`;

const HistoryText = styled.div`
  font-size: 0.9rem;
  color: var(--nb-ink);
  margin-bottom: 4px;
`;

const CollectionMeta = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 0.75rem;
  color: var(--nb-ink);

  @media (min-width: 480px) {
    flex-direction: row;
    gap: 15px;
  }
`;

const HistoryMeta = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 0.75rem;
  color: var(--nb-ink);

  @media (min-width: 480px) {
    flex-direction: row;
    gap: 15px;
  }
`;

const EmptyState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  text-align: center;
  color: var(--nb-ink);

  svg {
    margin-bottom: 15px;
    color: var(--nb-border);
  }

  p {
    margin: 0;
    font-size: 0.9rem;
  }
`;
const spin = keyframes`
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
`;

const MainContent = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-x: clip;
  width: 100%;

  @media (min-width: 768px) {
    max-height: 100vh;
  }
`;

const TopBar = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 20px;
  height: 70px;
  border-bottom: 1px solid var(--nb-border);
`;

const PageTitle = styled.h1`
  font-size: 1.5rem;
  font-weight: 600;
  color: var(--nb-ink);
  margin: 0;
`;

const HeaderActions = styled.div`
  display: flex;
  gap: 15px;
`;

const RefreshButton = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  background-color: var(--nb-blue);
  color: var(--nb-white);
  border: none;
  border-radius: 4px;
  padding: 8px 16px;
  font-size: 0.85rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    background-color: var(--nb-blue);
  }

  &:disabled {
    background-color: var(--nb-border);
    cursor: not-allowed;
  }

  .spinning {
    animation: ${spin} 1s linear infinite;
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

const ContentArea = styled.div`
  flex: 1;
  padding: 20px;
  overflow-y: auto;
`;

const StatsContainer = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: 20px;
  margin-bottom: 30px;

  @media (min-width: 480px) {
    grid-template-columns: repeat(2, 1fr);
  }

  @media (min-width: 768px) {
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  }
  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const StatCard = styled.div`
  background: rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  padding: 20px;
  box-shadow: var(--nb-shadow-md);
  display: flex;
  align-items: center;

  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const StatIcon = styled.div`
  width: 50px;
  height: 50px;
  border-radius: 50%;
  background-color: ${(props) =>
    props.color ? `${props.color}20` : "var(--nb-blue)20"};
  color: ${(props) => props.color || "var(--nb-blue)"};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.25rem;
  margin-right: 15px;
`;

const StatInfo = styled.div`
  flex: 1;
`;

const StatTitle = styled.div`
  font-size: 0.8rem;
  color: var(--nb-ink);
  margin-bottom: 5px;
`;

const StatValue = styled.div`
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--nb-ink);
`;

const DashboardContent = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: 20px;

  @media (min-width: 992px) {
    grid-template-columns: 2fr 1fr;
  }
`;

const MainSection = styled.div`
  background: rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  padding: 20px;
  box-shadow: var(--nb-shadow-md);
  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const SideSection = styled.div`
  background: rgba(255, 255, 255, 0.14);
  border-radius: 8px;
  padding: 20px;
  box-shadow: var(--nb-shadow-md);
  /* shared glass card */
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(120, 82, 12, 0.14), 0 2px 6px rgba(120, 82, 12, 0.08);
  animation: card-in 0.5s cubic-bezier(0.22, 1, 0.36, 1) backwards;
`;

const SectionHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 15px;
  border-bottom: 1px solid var(--nb-border);
`;

const SectionTitle = styled.h2`
  font-size: 1.1rem;
  font-weight: 600;
  color: var(--nb-ink);
  margin: 0;
`;

const ViewAllLink = styled.div`
  font-size: 0.8rem;
  color: var(--nb-blue);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`;

const ErrorAlert = styled.div`
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid var(--nb-border);
  border-radius: 8px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  margin-bottom: 30px;
`;

const ErrorIcon = styled(FaExclamationTriangle)`
  color: var(--nb-orange);
  font-size: 2rem;
  margin-bottom: 15px;
`;

const ErrorMessage = styled.div`
  font-size: 1rem;
  color: var(--nb-orange);
  margin-bottom: 20px;
`;

const RetryButton = styled.button`
  background-color: var(--nb-orange);
  color: var(--nb-white);
  border: none;
  border-radius: 4px;
  padding: 8px 20px;
  font-size: 0.9rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s;

  &:hover {
    background-color: var(--nb-orange);
  }

  &:disabled {
    background-color: var(--nb-orange);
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

const LoadingContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100vh;
  background: rgba(255, 255, 255, 0.14);
`;

const Spinner = styled.div`
  width: 50px;
  height: 50px;
  border: 4px solid var(--nb-muted);
  border-radius: 50%;
  border-top-color: var(--nb-blue);
  animation: ${spin} 1s linear infinite;
  margin-bottom: 20px;
`;

export default StaffDashboard;
