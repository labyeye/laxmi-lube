import React, { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import styled from "styled-components";
import axios from "axios";
import {
  LuHouse, LuTrophy, LuStore, LuShoppingCart, LuReceipt, LuWallet, LuCircleCheck,
  LuArrowLeftRight, LuIdCard, LuBoxes, LuChartLine, LuSettings,
  LuLogOut, LuMenu, LuX, LuFilePlus, LuCalendarCheck, LuHistory, LuCheckCheck,
  LuSearch, LuCamera,
} from "react-icons/lu";
import { FaWhatsapp } from "react-icons/fa";
import { imgUrl } from "./rewards/RewardsUI";
import logo from "../image/logo.png";

const ADMIN_MENU = [
  { to: "/admin", label: "Dashboard", icon: LuHouse },
  { to: "/admin/rewards", label: "Staff Rewards", icon: LuTrophy },
  { section: "Sales" },
  { to: "/admin/view-retailer", label: "Retailers", icon: LuStore, also: ["/admin/add-retailer"] },
  { to: "/admin/order-list", label: "Orders", icon: LuShoppingCart },
  { to: "/admin/bills", label: "Bills", icon: LuReceipt, also: ["/admin/bills-add"] },
  { to: "/admin/collections-history", label: "Collection History", icon: LuWallet },
  { to: "/admin/approved-collections", label: "Approved Collections", icon: LuCircleCheck },
  { to: "/admin/cash-and-sale", label: "Cash & Sale", icon: LuArrowLeftRight },
  { section: "Communications" },
  { to: "/admin/whatsapp-logs", label: "WhatsApp Logs", icon: FaWhatsapp },
  { to: "/admin/users", label: "Staff Directory", icon: LuIdCard },
  { section: "Inventory" },
  { to: "/admin/view-product", label: "Products", icon: LuBoxes, also: ["/admin/add-product"] },
  { section: "Reports" },
  { to: "/admin/tally-reports", label: "Tally Reports", icon: LuChartLine },
  { section: "Administration" },
  { to: "/admin/settings", label: "Settings", icon: LuSettings },
];

const STAFF_MENU = [
  { to: "/staff", label: "Dashboard", icon: LuHouse },
  { to: "/staff/rewards", label: "My rewards", icon: LuTrophy },
  { section: "Work" },
  { to: "/staff/order-create", label: "Create order", icon: LuFilePlus },
  { to: "/staff/bill-assigned-today", label: "Bills assigned today", icon: LuCalendarCheck },
  { to: "/staff/collections-history", label: "Collection history", icon: LuHistory },
  { to: "/staff/verify-collections", label: "Verify collections", icon: LuCheckCheck, verify: true },
];

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user")) || {};
  } catch {
    return {};
  }
};

// Top bar: page name, jump-to-page search, and the signed-in user with photo.
const AppHeader = () => {
  const [user, setUser] = useState(readUser);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const navigate = useNavigate();
  const isStaff = user.role === "staff";
  const isRetailer = user.role === "retailer";
  const pages = isRetailer ? [] : (isStaff ? STAFF_MENU.filter((m) => !m.verify) : ADMIN_MENU).filter((m) => m.to);
  const hits = query.trim()
    ? pages.filter((m) => m.label.toLowerCase().includes(query.trim().toLowerCase()))
    : [];
  const go = (to) => {
    setQuery("");
    navigate(to);
  };
  const name = user.name || "User";

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMessage("Uploading");
    try {
      const body = new FormData();
      body.append("photo", file);
      const res = await axios.post("https://backend.laxmilube.in/api/users/me/photo", body, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      const next = { ...readUser(), photo: res.data.photo };
      localStorage.setItem("user", JSON.stringify(next));
      setUser(next);
      setMessage("");
    } catch (err) {
      setMessage(err.response?.data?.message || "Photo upload failed");
    }
  };

  return (
    <HeaderBar>
      <HeaderTitle>
        <strong>Laxmi Lube</strong>
        <span>Private Limited</span>
      </HeaderTitle>
      {!isRetailer && (
        <Search
          onSubmit={(e) => {
            e.preventDefault();
            if (hits[0]) go(hits[0].to);
          }}
        >
          <LuSearch size={18} strokeWidth={1.5} aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pages" aria-label="Search pages" />
          {hits.length > 0 && (
            <Hits>
              {hits.map((m) => (
                <li key={m.to}>
                  <button type="button" onClick={() => go(m.to)}>
                    <m.icon size={16} aria-hidden /> {m.label}
                  </button>
                </li>
              ))}
            </Hits>
          )}
        </Search>
      )}
      <Profile title="Change your photo">
        {message && <small role="status">{message}</small>}
        <div>
          <UserName>{name}</UserName>
          <UserRole>{isRetailer ? "Retailer" : isStaff ? "Staff" : "Admin"}</UserRole>
        </div>
        <PhotoWrap>
          <UserAvatar name={name} photo={user.photo} size={44} />
          <CameraDot><LuCamera size={12} aria-hidden /></CameraDot>
        </PhotoWrap>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} aria-label="Change your photo" />
      </Profile>
    </HeaderBar>
  );
};

export const UserAvatar = ({ name = "U", photo, size = 36 }) => (
  <Avatar style={{ width: size, height: size }}>
    {photo ? <img src={imgUrl(photo)} alt="" /> : name.slice(0, 1).toUpperCase()}
  </Avatar>
);

export const AppSidebar = () => {
  const user = readUser();
  const isStaff = user.role === "staff";
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [canVerify, setCanVerify] = useState(!!user.permissions?.collections?.verify);

  useEffect(() => {
    if (!isStaff) return;
    axios
      .get("https://backend.laxmilube.in/api/users/me", {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((r) => setCanVerify(!!r.data?.permissions?.collections?.verify))
      .catch(() => {});
  }, [isStaff]);

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.href = "/login";
  };
  const close = () => setOpen(false);
  const menu = isStaff ? STAFF_MENU.filter((m) => !m.verify || canVerify) : ADMIN_MENU;
  const name = user.name || (isStaff ? "Staff" : "Admin");

  return (
    <>
      <MobileTopBar>
        <IconBtn type="button" onClick={() => setOpen(true)} aria-label="Open menu"><LuMenu size={18} /></IconBtn>
        <img src={logo} alt="" height="32" />
        <Brand>LLPL CRM</Brand>
      </MobileTopBar>
      {open && <Overlay onClick={close} />}
      <Sidebar $open={open}>
        <LogoRow>
          <img src={logo} alt="" height="40" />
          <Brand>LLPL CRM</Brand>
          <CloseBtn type="button" onClick={close} aria-label="Close menu"><LuX size={18} /></CloseBtn>
        </LogoRow>
        <NavMenu>
          {menu.map((m) =>
            m.section ? (
              <SectionLabel key={m.section}>{m.section}</SectionLabel>
            ) : (
              <li key={m.to}>
                <NavLink
                  to={m.to}
                  onClick={close}
                  $active={pathname === m.to || m.also?.includes(pathname)}
                  aria-current={pathname === m.to ? "page" : undefined}
                >
                  <m.icon size={18} strokeWidth={1.5} aria-hidden />
                  {m.label}
                </NavLink>
              </li>
            ),
          )}
        </NavMenu>
        <Foot>
          <UserAvatar name={name} photo={user.photo} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <UserName>{name}</UserName>
            <UserRole>{isStaff ? "Staff" : "Admin"}</UserRole>
          </div>
          <IconBtn type="button" onClick={logout} aria-label="Log out" title="Log out"><LuLogOut size={18} /></IconBtn>
        </Foot>
      </Sidebar>
    </>
  );
};

// The frosted window that sits on the background artwork.
// First child is the sidebar; everything else sits under the header.
export const AppShell = ({ children, className }) => {
  const [side, ...content] = React.Children.toArray(children);
  return (
    <Window className={className}>
      {side}
      <Column>
        <AppHeader />
        <Content className="app-content">{content}</Content>
      </Column>
    </Window>
  );
};

const Window = styled.div`
  display: flex;
  min-height: calc(100vh - 64px);
  margin: 32px;
  border-radius: 20px;
  background: rgba(255, 248, 233, 0.52);
  border: 1px solid rgba(255, 255, 255, 0.6);
  box-shadow: 0 8px 32px rgba(60, 42, 8, 0.12);
  position: relative;
  isolation: isolate;

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    backdrop-filter: blur(28px) saturate(1.1);
  }

  @media (max-width: 768px) {
    flex-direction: column;
    margin: 0;
    min-height: 100vh;
    border-radius: 0;
    border: none;
  }
`;

const Column = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column;`;
const Content = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; > * { flex: 1; }`;
const glass = "background: rgba(255, 255, 255, 0.5); border: 1px solid rgba(255, 255, 255, 0.75);";
const HeaderBar = styled.header`
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 20px 32px 4px;
  position: relative;
  z-index: 90;
  @media (max-width: 768px) { padding: 12px 16px 0; gap: 12px; }
`;
const HeaderTitle = styled.div`
  display: flex;
  flex-direction: column;
  min-width: 180px;
  strong { font-size: 16px; font-weight: 600; }
  span { font-size: 12px; color: var(--nb-text-secondary); }
  @media (max-width: 1000px) { display: none; }
`;
const Search = styled.form`
  ${glass}
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 44px;
  padding: 0 16px;
  border-radius: 12px;
  color: var(--nb-text-secondary);
  input { flex: 1; min-width: 0; border: none; background: transparent; font: inherit; font-size: 14px; color: var(--nb-ink); outline: none; }
  &:focus-within { border-color: var(--nb-gold); }
`;
const Hits = styled.ul`
  position: absolute;
  top: 48px;
  left: 0;
  right: 0;
  list-style: none;
  padding: 4px;
  margin: 0;
  background: var(--nb-cream);
  border: 1px solid var(--nb-border);
  border-radius: 12px;
  box-shadow: var(--nb-shadow-lg);
  button { display: flex; gap: 12px; align-items: center; width: 100%; padding: 8px 12px; border: none; border-radius: 8px; background: transparent; font: inherit; font-size: 14px; color: var(--nb-ink); cursor: pointer; }
  button:hover { background: var(--nb-blue-light); }
`;
const Profile = styled.label`
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
  text-align: right;
  cursor: pointer;
  small { font-size: 12px; color: var(--nb-text-secondary); }
  input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  &:focus-within { outline: 2px solid var(--nb-gold); border-radius: 8px; }
`;
const PhotoWrap = styled.span`position: relative; display: flex;`;
const CameraDot = styled.span`position: absolute; right: -4px; bottom: -4px; width: 20px; height: 20px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--nb-blue); color: #fff;`;

const Layout = ({ children }) => (
  <AppShell>
    <AppSidebar />
    <MainContent>{children}</MainContent>
  </AppShell>
);

// ── Styled Components ──────────────────────────────────────────────────────────

const MobileTopBar = styled.div`
  display: none;
  position: sticky;
  top: 0;
  height: 56px;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  background: var(--nb-cream);
  border-bottom: 1px solid var(--nb-border);
  z-index: 100;
  @media (max-width: 768px) { display: flex; }
`;
const Overlay = styled.div`
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(20, 30, 50, 0.45);
  z-index: 150;
  @media (max-width: 768px) { display: block; }

`;
const Sidebar = styled.aside`
  width: 248px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 16px;
  align-self: flex-start;
  height: calc(100vh - 32px);
  border-right: 1px solid var(--nb-border);
  @media (max-width: 768px) {
    position: fixed;
    top: 0;
    left: 0;
    height: 100%;
    z-index: 200;
    background: var(--nb-cream);
    transform: translateX(${(p) => (p.$open ? "0" : "-100%")});
    visibility: ${(p) => (p.$open ? "visible" : "hidden")};
    transition: transform 0.3s ease, visibility 0.3s;
  }
`;
const LogoRow = styled.div`display: flex; align-items: center; gap: 12px; padding: 20px 20px 16px;`;
const Brand = styled.span`font-size: 16px; font-weight: 600; color: var(--nb-ink);`;
const IconBtn = styled.button`
  width: 36px;
  height: 36px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--nb-ink);
  cursor: pointer;
  &:hover { background: var(--nb-muted); }
`;
const CloseBtn = styled(IconBtn)`
  display: none;
  margin-left: auto;
  @media (max-width: 768px) { display: flex; }
`;
const NavMenu = styled.ul`list-style: none; margin: 0; padding: 0 12px 16px; flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin;`;
const SectionLabel = styled.li`padding: 20px 12px 8px; font-size: 12px; color: var(--nb-text-secondary);`;
const NavLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 12px;
  height: 36px;
  margin-bottom: 2px;
  padding: 0 12px;
  border-radius: 8px;
  font-size: 14px;
  text-decoration: none;
  color: ${(p) => (p.$active ? "#fff" : "var(--nb-ink)")};
  background: ${(p) => (p.$active ? "var(--nb-blue)" : "transparent")};
  svg { flex: none; color: ${(p) => (p.$active ? "var(--nb-gold)" : "var(--nb-text-secondary)")}; }
  &:hover { background: ${(p) => (p.$active ? "var(--nb-blue)" : "var(--nb-blue-light)")}; }
  &:focus-visible { outline: 2px solid var(--nb-gold); }
`;
const Foot = styled.div`display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-top: 1px solid var(--nb-border);`;
const Avatar = styled.div`width: 36px; height: 36px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--nb-gold); color: var(--nb-ink); font-weight: 600; overflow: hidden; img { width: 100%; height: 100%; object-fit: cover; }`;
const UserName = styled.div`font-size: 14px; font-weight: 500; color: var(--nb-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const UserRole = styled.div`font-size: 12px; color: var(--nb-text-secondary);`;
const MainContent = styled.main`
  flex: 1;
  min-width: 0;
  padding: 24px 32px 32px;
  overflow-x: clip;
  @media (max-width: 768px) { padding: 16px; }
`;

export default Layout;
