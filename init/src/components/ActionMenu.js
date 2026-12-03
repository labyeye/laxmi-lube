// One button that opens a list of page actions.
import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { LuChevronDown } from "react-icons/lu";

const ActionMenu = ({ label = "Actions", items }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.key === "Escape" || (e.type === "mousedown" && !ref.current.contains(e.target))) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <Wrap ref={ref}>
      <Trigger type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {label} <LuChevronDown size={16} aria-hidden />
      </Trigger>
      {open && (
        <List>
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            </li>
          ))}
        </List>
      )}
    </Wrap>
  );
};

const Wrap = styled.div`position: relative; flex: none;`;
const Trigger = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 20px;
  border: none;
  border-radius: 999px;
  background: var(--nb-blue);
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  &:hover { background: var(--nb-blue-medium); }
`;
const List = styled.ul`
  position: absolute;
  top: 48px;
  left: 0;
  z-index: 300;
  min-width: 200px;
  margin: 0;
  padding: 8px;
  list-style: none;
  background: var(--nb-cream);
  border: 1px solid var(--nb-border);
  border-radius: 16px;
  box-shadow: var(--nb-shadow-lg);
  button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 8px 12px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--nb-ink);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  button:hover { background: var(--nb-blue-light); }
`;

export default ActionMenu;
