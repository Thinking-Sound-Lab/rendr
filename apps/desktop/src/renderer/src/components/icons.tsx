import type { ReactNode } from "react";

// Line icons drawn on a 16-unit grid, in the text colour.

interface IconProps {
  size?: number;
  className?: string;
}

function Icon({ size = 16, className = "icon", children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.5 1.5h4.9A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />
    </Icon>
  );
}

export function LaptopIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 4h9a.5.5 0 0 1 .5.5V10H3V4.5a.5.5 0 0 1 .5-.5zM1.5 12.5h13" />
    </Icon>
  );
}

export function TerminalIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 3.5h10a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5zM5 6.5 7 8l-2 1.5M8.5 10H11" />
    </Icon>
  );
}

/** A helper agent. */
export function SparkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 2.5c.4 2.9 2.6 5.1 5.5 5.5-2.9.4-5.1 2.6-5.5 5.5-.4-2.9-2.6-5.1-5.5-5.5 2.9-.4 5.1-2.6 5.5-5.5z" />
    </Icon>
  );
}

export function ChevronIcon({ open = true, ...props }: IconProps & { open?: boolean }) {
  return (
    <Icon size={12} className={open ? "chevron" : "chevron chevron-closed"} {...props}>
      <path d="M4 6l4 4 4-4" strokeWidth="1.6" />
    </Icon>
  );
}

export function SettingsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.75v1.7M8 12.55v1.7M1.75 8h1.7M12.55 8h1.7M3.58 3.58l1.2 1.2M11.22 11.22l1.2 1.2M3.58 12.42l1.2-1.2M11.22 4.78l1.2-1.2" />
      <circle cx="8" cy="8" r="4.5" />
    </Icon>
  );
}

export function FileIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 1.75h5l3 3v9.5H4zM9 1.75v3h3" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeWidth="1.6" />
    </Icon>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 2 3.5 3.8v3.8c0 2.9 1.9 5 4.5 6 2.6-1 4.5-3.1 4.5-6V3.8L8 2Z" />
    </Icon>
  );
}

export function ArrowUpIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 13V3.5M3.5 8 8 3.5 12.5 8" strokeWidth="1.7" />
    </Icon>
  );
}

/** Sends a message into the agent's reply under way. */
export function SteerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 13V9.5a3 3 0 0 1 3-3h6M9.5 3.5l3 3-3 3" strokeWidth="1.7" />
    </Icon>
  );
}

/** Adds a message to those waiting for the agent's reply to end. */
export function QueueIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 4h8M2.5 8h8M2.5 12h5M12.5 10v4M10.5 12h4" strokeWidth="1.6" />
    </Icon>
  );
}

export function PencilIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M10.5 3.5l2 2L6 12H4v-2z" />
    </Icon>
  );
}

export function StopIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4.5" y="4.5" width="7" height="7" rx="1.2" fill="currentColor" stroke="none" />
    </Icon>
  );
}
