import axios from "axios";
import * as dotenv from "dotenv";
import { RedmineProject, RedmineIssue, StatusChange, MOCK_PROJECTS, MOCK_ISSUES } from "./mock-data";
// Mute console.log during dotenv.config() to prevent polluting stdout in MCP stdio transport
const originalLog = console.log;
console.log = (...args: any[]) => {
  console.error(...args);
};
dotenv.config();
console.log = originalLog;

// In-memory store for mutations when in mock mode
let inMemoryIssues = [...MOCK_ISSUES];
let inMemoryProjects = [...MOCK_PROJECTS];

const REDMINE_URL = process.env.REDMINE_URL || "";
const REDMINE_API_KEY = process.env.REDMINE_API_KEY || "";

/**
 * Checks if the client should run in mock mode.
 * Returns true if the environment variables are not set or left as placeholders.
 */
export function isMockMode(): boolean {
  if (!REDMINE_URL || !REDMINE_API_KEY) {
    return true;
  }
  if (REDMINE_URL.includes("cua-ban.com") || REDMINE_API_KEY.includes("your_api_key_here")) {
    return true;
  }
  return false;
}

// Axio instance with default auth headers for Redmine API
const client = axios.create({
  baseURL: REDMINE_URL,
  headers: {
    "X-Redmine-API-Key": REDMINE_API_KEY,
    "Content-Type": "application/json",
  },
});

export async function getProjects(): Promise<RedmineProject[]> {
  if (isMockMode()) {
    console.warn("[RedmineClient] Running in MOCK MODE: returning mock projects.");
    return inMemoryProjects;
  }

  try {
    // Redmine mặc định chỉ trả 25 project/trang: lặp offset tới khi đủ total_count. O(P / 100) request.
    const projects: any[] = [];
    let totalCount = Infinity;
    while (projects.length < totalCount) {
      const response = await client.get("/projects.json", {
        params: { limit: 100, offset: projects.length },
      });
      // Redmine API returns: { projects: [ ... ], total_count }
      totalCount = response.data.total_count ?? 0;
      if (response.data.projects.length === 0) break; // phòng total_count sai -> tránh lặp vô hạn
      projects.push(...response.data.projects);
    }
    return projects.map((p: any) => ({
      id: p.id,
      name: p.name,
      identifier: p.identifier,
      description: p.description || "",
    }));
  } catch (error: any) {
    console.error("[RedmineClient] Error fetching projects:", error.message);
    throw new Error(`Failed to fetch projects from Redmine: ${error.message}`);
  }
}

export async function getProjectIssues(
  projectId: string | number,
  statusId: string = "*"
): Promise<RedmineIssue[]> {
  if (isMockMode()) {
    console.warn(`[RedmineClient] Running in MOCK MODE: returning mock issues for project ${projectId}.`);
    // In mock mode, we map everything to our mock project ID 1
    const pId = Number(projectId) || 1;
    return inMemoryIssues.filter((issue) => issue.project.id === pId);
  }

  try {
    const response = await client.get("/issues.json", {
      params: {
        project_id: projectId,
        status_id: statusId,
        limit: 100, // retrieve up to 100 issues
      },
    });
    // Redmine API returns: { issues: [ ... ] }
    return response.data.issues.map((issue: any) => ({
      id: issue.id,
      project: issue.project,
      tracker: issue.tracker,
      status: issue.status,
      priority: issue.priority,
      subject: issue.subject,
      description: issue.description || "",
      start_date: issue.start_date || "",
      due_date: issue.due_date || "",
      done_ratio: issue.done_ratio || 0,
      estimated_hours: issue.estimated_hours || null,
      assigned_to: issue.assigned_to,
      parent: issue.parent,
    }));
  } catch (error: any) {
    console.error(`[RedmineClient] Error fetching issues for project ${projectId}:`, error.message);
    throw new Error(`Failed to fetch project issues: ${error.message}`);
  }
}

// Cache tên trạng thái: journals chỉ lưu status_id nên cần map id -> tên (gọi API 1 lần)
let statusNamesCache: Promise<Map<string, string>> | null = null;

function getStatusNames(): Promise<Map<string, string>> {
  if (!statusNamesCache) {
    statusNamesCache = client
      .get("/issue_statuses.json")
      .then((res) => new Map<string, string>(res.data.issue_statuses.map((s: any) => [String(s.id), s.name])))
      .catch((error: any) => {
        statusNamesCache = null; // cho phép thử lại ở lần gọi sau
        console.error("[RedmineClient] Error fetching issue statuses:", error.message);
        return new Map<string, string>();
      });
  }
  return statusNamesCache;
}

/**
 * Lọc journals chỉ giữ các lần đổi trạng thái (vd: kéo task sang Done),
 * dùng để tính thời gian hoàn thành thực tế. O(J * D) với J journals, D details mỗi journal.
 */
function toStatusHistory(journals: any[] | undefined, statusNames: Map<string, string>): StatusChange[] {
  const nameOf = (id: string | null) => (id == null ? null : statusNames.get(String(id)) ?? `#${id}`);
  return (journals ?? []).flatMap((journal: any) =>
    (journal.details ?? [])
      .filter((d: any) => d.property === "attr" && d.name === "status_id")
      .map((d: any) => ({
        at: journal.created_on,
        by: journal.user?.name ?? "",
        from: nameOf(d.old_value),
        to: nameOf(d.new_value) ?? "",
      }))
  );
}

export async function getIssueDetails(issueId: number): Promise<RedmineIssue> {
  if (isMockMode()) {
    console.warn(`[RedmineClient] Running in MOCK MODE: returning mock details for issue #${issueId}.`);
    const issue = inMemoryIssues.find((i) => i.id === issueId);
    if (!issue) {
      throw new Error(`Issue #${issueId} not found in mock database.`);
    }

    // Find children issues
    const children = inMemoryIssues
      .filter((i) => i.parent?.id === issueId)
      .map((i) => ({
        id: i.id,
        tracker: i.tracker,
        subject: i.subject,
        status: i.status,
      }));

    return {
      ...issue,
      children: children.length > 0 ? children : undefined,
    };
  }

  try {
    const [response, statusNames] = await Promise.all([
      client.get(`/issues/${issueId}.json`, {
        params: {
          include: "children,journals",
        },
      }),
      getStatusNames(),
    ]);
    const issue = response.data.issue;
    return {
      id: issue.id,
      project: issue.project,
      tracker: issue.tracker,
      status: issue.status,
      priority: issue.priority,
      subject: issue.subject,
      description: issue.description || "",
      start_date: issue.start_date || "",
      due_date: issue.due_date || "",
      done_ratio: issue.done_ratio || 0,
      estimated_hours: issue.estimated_hours || null,
      assigned_to: issue.assigned_to,
      parent: issue.parent,
      children: issue.children,
      created_on: issue.created_on,
      closed_on: issue.closed_on ?? null,
      spent_hours: issue.spent_hours ?? null,
      status_history: toStatusHistory(issue.journals, statusNames),
    };
  } catch (error: any) {
    console.error(`[RedmineClient] Error fetching issue details for #${issueId}:`, error.message);
    throw new Error(`Failed to fetch issue details for #${issueId}: ${error.message}`);
  }
}

export async function createIssue(issueData: {
  project_id: number;
  subject: string;
  parent_issue_id?: number;
  description?: string;
  due_date?: string;
  tracker_id?: number;
  fixed_version_id?: number;
  status_id?: number;
  priority_id?: number;
  start_date?: string;
  estimated_hours?: number;
}): Promise<RedmineIssue> {
  if (isMockMode()) {
    console.warn("[RedmineClient] Running in MOCK MODE: writing new issue to in-memory store.");
    const newId = Math.max(...inMemoryIssues.map((i) => i.id), 4000) + 1;
    const project = inMemoryProjects.find((p) => p.id === issueData.project_id) || {
      id: issueData.project_id,
      name: `Project ${issueData.project_id}`,
      identifier: `project-${issueData.project_id}`,
      description: "",
    };

    const newIssue: RedmineIssue = {
      id: newId,
      project: { id: project.id, name: project.name },
      tracker: { id: issueData.tracker_id || 5, name: issueData.tracker_id === 3 ? "User Stories" : issueData.tracker_id === 1 ? "Task" : "Features" },
      status: { id: issueData.status_id || 9, name: issueData.status_id === 9 ? "Sprint Backlog" : issueData.status_id === 2 ? "In Progress" : "New" },
      priority: { id: issueData.priority_id || 1, name: "Normal" },
      subject: issueData.subject,
      description: issueData.description || "",
      start_date: issueData.start_date || new Date().toISOString().split("T")[0],
      due_date: issueData.due_date || "",
      done_ratio: 0,
      estimated_hours: issueData.estimated_hours || null,
      parent: issueData.parent_issue_id ? { id: issueData.parent_issue_id } : undefined,
    };

    inMemoryIssues.push(newIssue);
    return newIssue;
  }

  try {
    const payload = {
      issue: {
        project_id: issueData.project_id,
        subject: issueData.subject,
        parent_issue_id: issueData.parent_issue_id,
        description: issueData.description,
        due_date: issueData.due_date,
        tracker_id: issueData.tracker_id,
        fixed_version_id: issueData.fixed_version_id,
        status_id: issueData.status_id,
        priority_id: issueData.priority_id,
        start_date: issueData.start_date,
        estimated_hours: issueData.estimated_hours,
      },
    };
    const response = await client.post("/issues.json", payload);
    const issue = response.data.issue;
    return {
      id: issue.id,
      project: issue.project,
      tracker: issue.tracker,
      status: issue.status,
      priority: issue.priority,
      subject: issue.subject,
      description: issue.description || "",
      start_date: issue.start_date || "",
      due_date: issue.due_date || "",
      done_ratio: issue.done_ratio || 0,
      estimated_hours: issue.estimated_hours || null,
      assigned_to: issue.assigned_to,
      parent: issue.parent,
    };
  } catch (error: any) {
    console.error("[RedmineClient] Error creating issue:", error.message);
    throw new Error(`Failed to create issue in Redmine: ${error.message}`);
  }
}

export async function updateIssue(
  issueId: number,
  updateData: {
    notes?: string;
    status_id?: number;
    done_ratio?: number;
    description?: string;
    subject?: string;
    estimated_hours?: number;
    assigned_to_id?: number;
    priority_id?: number;
    start_date?: string;
    due_date?: string;
  }
): Promise<{ id: number; message: string }> {
  if (isMockMode()) {
    console.warn(`[RedmineClient] Running in MOCK MODE: updating issue #${issueId}.`);
    const issue = inMemoryIssues.find((i) => i.id === issueId);
    if (!issue) {
      throw new Error(`Issue #${issueId} not found in mock database.`);
    }
    if (updateData.subject !== undefined) issue.subject = updateData.subject;
    if (updateData.description !== undefined) issue.description = updateData.description;
    if (updateData.status_id !== undefined) {
      issue.status = { id: updateData.status_id, name: `Status ${updateData.status_id}` };
    }
    if (updateData.done_ratio !== undefined) issue.done_ratio = updateData.done_ratio;
    if (updateData.estimated_hours !== undefined) issue.estimated_hours = updateData.estimated_hours;
    if (updateData.priority_id !== undefined) {
      issue.priority = { id: updateData.priority_id, name: `Priority ${updateData.priority_id}` };
    }
    if (updateData.start_date !== undefined) issue.start_date = updateData.start_date;
    if (updateData.due_date !== undefined) issue.due_date = updateData.due_date;
    return { id: issueId, message: `Issue #${issueId} updated successfully (Mock Mode).` };
  }

  try {
    const payload: Record<string, any> = { issue: {} };
    if (updateData.notes !== undefined) payload.issue.notes = updateData.notes;
    if (updateData.status_id !== undefined) payload.issue.status_id = updateData.status_id;
    if (updateData.done_ratio !== undefined) payload.issue.done_ratio = updateData.done_ratio;
    if (updateData.description !== undefined) payload.issue.description = updateData.description;
    if (updateData.subject !== undefined) payload.issue.subject = updateData.subject;
    if (updateData.estimated_hours !== undefined) payload.issue.estimated_hours = updateData.estimated_hours;
    if (updateData.assigned_to_id !== undefined) payload.issue.assigned_to_id = updateData.assigned_to_id;
    if (updateData.priority_id !== undefined) payload.issue.priority_id = updateData.priority_id;
    if (updateData.start_date !== undefined) payload.issue.start_date = updateData.start_date;
    if (updateData.due_date !== undefined) payload.issue.due_date = updateData.due_date;

    await client.put(`/issues/${issueId}.json`, payload);
    return {
      id: issueId,
      message: `Issue #${issueId} updated successfully.`,
    };
  } catch (error: any) {
    console.error(`[RedmineClient] Error updating issue #${issueId}:`, error.message);
    throw new Error(`Failed to update issue #${issueId} in Redmine: ${error.message}`);
  }
}
