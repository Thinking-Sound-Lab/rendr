import { load, save } from "./storage.ts";

// The project folders in the sidebar (newest first), the one a new chat goes in, and which are collapsed.
const PROJECTS_KEY = "rendr.projects";
const CURRENT_KEY = "rendr.projectDir";
const COLLAPSED_KEY = "rendr.collapsedProjects";

function loadList(key: string): string[] {
  try {
    const value: unknown = JSON.parse(load(key) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function loadProjects(): { projects: string[]; current: string | null } {
  const projects = loadList(PROJECTS_KEY);
  const current = load(CURRENT_KEY);
  // Before rendr kept a list, it kept just the one folder.
  if (current && !projects.includes(current)) projects.unshift(current);
  return { projects, current: current ?? projects[0] ?? null };
}

export function saveProjects(projects: string[], current: string | null): void {
  save(PROJECTS_KEY, JSON.stringify(projects));
  if (current) save(CURRENT_KEY, current);
}

export function loadCollapsed(): Set<string> {
  return new Set(loadList(COLLAPSED_KEY));
}

export function saveCollapsed(collapsed: Set<string>): void {
  save(COLLAPSED_KEY, JSON.stringify([...collapsed]));
}

export function folderName(dir: string): string {
  return dir.split("/").pop() || dir;
}
