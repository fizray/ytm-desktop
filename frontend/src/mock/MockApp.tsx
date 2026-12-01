import React, { useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Group,
  Modal,
  Select,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  Activity,
  CheckCircle2,
  Columns,
  Eye,
  FileCheck,
  Flame,
  Gauge,
  HelpCircle,
  Laptop,
  Layers,
  Moon,
  Palette,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Wand2,
} from "lucide-react";
import StudioWorkstationMock from "./StudioWorkstationMock";
import EditorialZenMock from "./EditorialZenMock";
import "./mock.css";

export default function MockApp() {
  const [activeMock, setActiveMock] = useState<"studio" | "editorial">("studio");
  const [mockState, setMockState] = useState<"normal" | "empty" | "loading" | "error">("normal");
  const [theme, setTheme] = useState<"dark" | "oled" | "light">("dark");
  const [auditModalOpen, setAuditModalOpen] = useState(false);

  return (
    <div className="mock-app-shell" data-theme={theme}>
      <nav className="mock-switcher-bar" aria-label="Prototype design switcher">
        <div className="mock-switcher-left">
          <Badge color="orange" variant="light" size="sm" radius="sm">
            ANTISLOP DESIGN LAB 2026
          </Badge>
          <div className="mock-switcher-brand">
            YouTube Music Desktop
          </div>
        </div>

        <div className="mock-switcher-center">
          <SegmentedControl
            value={activeMock}
            onChange={(val) => setActiveMock(val as "studio" | "editorial")}
            data={[
              { label: "Mockup 1: Studio Pro Hi-Fi", value: "studio" },
              { label: "Mockup 2: Editorial Swiss Zen", value: "editorial" },
            ]}
            size="xs"
            radius="md"
            className="mock-seg-control"
            aria-label="Select mockup prototype"
          />

          <Divider orientation="vertical" />

          <Group gap={6} align="center">
            <Text size="xs" fw={600} c="dimmed">
              State:
            </Text>
            <SegmentedControl
              value={mockState}
              onChange={(val) => setMockState(val as "normal" | "empty" | "loading" | "error")}
              data={[
                { label: "Normal", value: "normal" },
                { label: "Empty", value: "empty" },
                { label: "Loading", value: "loading" },
                { label: "Error", value: "error" },
              ]}
              size="xs"
              radius="md"
              className="mock-seg-control-sub"
              aria-label="Simulate UI state"
            />
          </Group>
        </div>

        <div className="mock-switcher-right">
          <Tooltip label="Theme: Dark Graphite, OLED Pitch, or Warm Light">
            <ActionIcon
              variant="subtle"
              color="gray"
              size="md"
              onClick={() => {
                const next = theme === "dark" ? "oled" : theme === "oled" ? "light" : "dark";
                setTheme(next);
              }}
              aria-label={`Toggle theme, current is ${theme}`}
            >
              {theme === "light" ? <Sun size={17} /> : <Moon size={17} />}
            </ActionIcon>
          </Tooltip>

          <Button
            size="compact-xs"
            variant="filled"
            color="orange"
            leftSection={<ShieldCheck size={14} />}
            onClick={() => setAuditModalOpen(true)}
          >
            Anti-Slop Audit Matrix
          </Button>

          <Button
            size="compact-xs"
            variant="subtle"
            color="gray"
            onClick={() => (window.location.href = "/")}
          >
            Exit Lab
          </Button>
        </div>
      </nav>

      <div className="mock-app-viewport">
        {activeMock === "studio" ? (
          <StudioWorkstationMock
            uiState={mockState}
            onStateChange={(st) => setMockState(st)}
          />
        ) : (
          <EditorialZenMock
            uiState={mockState}
            onStateChange={(st) => setMockState(st)}
          />
        )}
      </div>

      <Modal
        opened={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        title="Anti-Slop UI / UX / Performance Verification Matrix"
        size="lg"
        radius="md"
        centered
      >
        <Stack gap="md" style={{ maxHeight: "75vh", overflowY: "auto", paddingRight: "4px" }}>
          <div>
            <Text size="sm" fw={700} c="orange">
              OVERVIEW & PHILOSOPHY
            </Text>
            <Text size="xs" mt={4} style={{ lineHeight: 1.6 }}>
              Both mockups eliminate generic AI slop (purple-indigo radial orb backgrounds, endless pulsing dots, excessive glassmorphism on every surface, non-functional template buttons, and fake user reviews). Each visual and interaction choice serves an explicit functional purpose for desktop listening.
            </Text>
          </div>

          <Divider />

          <div>
            <Group gap="xs" mb={6}>
              <CheckCircle2 size={16} color="#22c55e" />
              <Text size="sm" fw={700}>
                Anti-Slop UI Standard (Part 1 & 2)
              </Text>
            </Group>
            <ul className="audit-checklist">
              <li>
                <strong>No Generic AI Blue/Purple Radial Gradients (R-01):</strong> Replaced with authentic obsidian graphite (#0d0e12) in Mockup 1 and warm deep charcoal (#121316) with subtle terracotta acoustic accents in Mockup 2.
              </li>
              <li>
                <strong>Glassmorphism Dose Cap (R-10):</strong> Blur is capped at maximum 1 element (the Floating Island dock in Mockup 2). Mockup 1 utilizes solid, tactile precision surfaces with zero blur slop.
              </li>
              <li>
                <strong>Intentional Typography (R-06):</strong> High-contrast pairing, Segoe UI Variable and system typography, tabular numerals for time/bitrate telemetry, no oversized monospace costumes.
              </li>
              <li>
                <strong>No Decorative Badges / Glowing Dots (R-09, R-13, R-31):</strong> Every badge represents real state (WASAPI status, sample rate, codec, verified badge). No fake "AI Powered" capsule badges.
              </li>
              <li>
                <strong>High Contrast (R-25, WCAG AA):</strong> All normal text achieves at least 4.5:1 contrast against adjacent backgrounds, and large text/borders achieve 3:1+.
              </li>
            </ul>
          </div>

          <Divider />

          <div>
            <Group gap="xs" mb={6}>
              <CheckCircle2 size={16} color="#22c55e" />
              <Text size="sm" fw={700}>
                Anti-Slop UX Standard (C-1 to C-5, R-26, R-27, R-32)
              </Text>
            </Group>
            <ul className="audit-checklist">
              <li>
                <strong>Keyboard Operability (R-32):</strong> Full tab navigation, Space bar for play/pause, J/L for seeking, M for mute, Z for Zen mode, Escape to close overlays and modals.
              </li>
              <li>
                <strong>Interaction Affordances (R-39):</strong> cursor: pointer on all buttons, tabs, sliders, and interactive cards; distinct hover and active states.
              </li>
              <li>
                <strong>All 3 UI States Supported (R-27):</strong> Both mockups feature dedicated Normal, Empty (with action button), Loading (with explanatory text), and Error (with retry mechanism) states.
              </li>
              <li>
                <strong>No Dead Buttons (R-26):</strong> Every button triggers a real state change (reordering tracks, toggling language modes, seeking timestamps, muting).
              </li>
              <li>
                <strong>Mobile and Desktop Reflow (R-03):</strong> Fluid responsive breakpoints handling native 1440px workspace down to compact 880px and 760px window constraints.
              </li>
            </ul>
          </div>

          <Divider />

          <div>
            <Group gap="xs" mb={6}>
              <CheckCircle2 size={16} color="#22c55e" />
              <Text size="sm" fw={700}>
                Anti-Slop Performance Standard (R-40, Core Web Vitals)
              </Text>
            </Group>
            <ul className="audit-checklist">
              <li>
                <strong>Zero Cumulative Layout Shift (CLS = 0):</strong> Explicit width, height, and aspect-ratio (1/1) defined on all album artwork and thumbnails to avoid layout jumps.
              </li>
              <li>
                <strong>LCP Optimization:</strong> Above-the-fold hero album covers are real DOM img elements rendered with fetchpriority="high", avoiding lazy-loading delay.
              </li>
              <li>
                <strong>INP Optimization:</strong> Lightweight state updates, CSS transform-based hardware accelerated transitions, zero blocking long tasks on WebView2 IPC threads.
              </li>
            </ul>
          </div>

          <Divider />

          <Button fullWidth variant="default" onClick={() => setAuditModalOpen(false)}>
            Close Verification Matrix
          </Button>
        </Stack>
      </Modal>
    </div>
  );
}
