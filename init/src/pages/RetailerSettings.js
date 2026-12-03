import React, { useState } from "react";
import styled from "styled-components";
import { FaCog, FaPuzzlePiece, FaFont, FaShieldAlt } from "react-icons/fa";
import RetailerLayout from "../components/RetailerLayout";
import ModuleSettings from "./ModuleSettings";
import ModuleNameCustomization from "./ModuleNameCustomization";
import PermissionTemplates from "../components/PermissionTemplates";

const RetailerSettings = () => {
  const [activeTab, setActiveTab] = useState("fields");

  return (
    <RetailerLayout>
      <Container>
        <Header>
          <HeaderIcon>
            <FaCog size={28} />
          </HeaderIcon>
          <HeaderText>
            <Title>Settings</Title>
            <Description>
              Configure modules, field definitions, and permission templates
            </Description>
          </HeaderText>
        </Header>

        <TabContainer>
          <Tab
            active={activeTab === "fields"}
            onClick={() => setActiveTab("fields")}
          >
            <FaPuzzlePiece /> Module Fields
          </Tab>
          <Tab
            active={activeTab === "names"}
            onClick={() => setActiveTab("names")}
          >
            <FaFont /> Module Names
          </Tab>
          <Tab
            active={activeTab === "permissions"}
            onClick={() => setActiveTab("permissions")}
          >
            <FaShieldAlt /> Permissions
          </Tab>
        </TabContainer>

        <ContentWrapper>
          {activeTab === "fields" && <ModuleSettings />}
          {activeTab === "names" && <ModuleNameCustomization />}
          {activeTab === "permissions" && <PermissionTemplates />}
        </ContentWrapper>
      </Container>
    </RetailerLayout>
  );
};

const Container = styled.div`
  padding: 0;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.75rem 2rem;
  background: transparent;
  border-bottom: 1px solid var(--nb-border);
  box-shadow: var(--nb-shadow-sm);
`;

const HeaderIcon = styled.div`
  color: var(--nb-blue);
  display: flex;
  align-items: center;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 12px;
  padding: 0.5rem;
  box-shadow: var(--nb-shadow-sm);
`;

const HeaderText = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
`;

const Title = styled.h1`
  color: var(--nb-blue);
  margin: 0 0 0.25rem 0;
  font-size: 1.5rem;
  font-weight: 600;
`;

const Description = styled.p`
  color: var(--nb-blue);
  opacity: 0.85;
  font-size: 1rem;
  margin: 0;
  font-weight: 500;
`;

const TabContainer = styled.div`
  display: flex;
  background: rgba(255, 255, 255, 0.14);
  border-bottom: 1px solid var(--nb-border);
  padding: 0 2rem;
  gap: 0.5rem;
  box-shadow: var(--nb-shadow-sm);
`;

const Tab = styled.button`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 8px 16px;
  margin: 8px 0;
  background: ${(p) => (p.active ? "var(--nb-blue)" : "transparent")};
  color: ${(p) => (p.active ? "var(--nb-white)" : "var(--nb-ink)")};
  border: none;
  border-radius: 8px;
  font-size: 0.9rem;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    background: ${(p) =>
      p.active ? "var(--nb-blue-medium)" : "var(--nb-blue-light)"};
  }
`;

const ContentWrapper = styled.div`
  background: rgba(255, 255, 255, 0.14);
  min-height: 300px;
  border-radius: 0 0 12px 12px;
  box-shadow: var(--nb-shadow-sm);
`;

export default RetailerSettings;
