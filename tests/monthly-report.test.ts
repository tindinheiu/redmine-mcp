import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as path from "node:path";
import test from "node:test";
import {
  buildMonthCalendar,
  groupIssuesByProjectAndStory,
  isIssueActiveInMonth,
} from "../src/monthly-report";
import { RedmineIssue } from "../src/mock-data";

test("buildMonthCalendar returns 30 days and 21 working days for Nov 2026", () => {
  const cal = buildMonthCalendar(2026, 11);
  assert.equal(cal.days.length, 30);
  assert.equal(cal.monthStartIso, "2026-11-01");
  assert.equal(cal.monthEndIso, "2026-11-30");
  // 1/11/2026 là Chủ nhật (weekend), 2/11 là Thứ 2
  assert.equal(cal.days[0].isWeekend, true);
  assert.equal(cal.days[0].dayName, "CN");
  assert.equal(cal.days[1].isWeekend, false);
  assert.equal(cal.days[1].dayName, "T2");
  // Tháng 11/2026 có 21 ngày T2-T6
  assert.equal(cal.workingDaysCount, 21);
});

test("isIssueActiveInMonth detects created_on, closed_on, updated_on, and status_history", () => {
  const baseIssue: RedmineIssue = {
    id: 100,
    project: { id: 1, name: "P1" },
    tracker: { id: 5, name: "Features" },
    status: { id: 3, name: "Resolved" },
    priority: { id: 1, name: "Normal" },
    subject: "Test",
    description: "",
    start_date: "",
    due_date: "",
    done_ratio: 100,
    estimated_hours: 8,
  };

  assert.equal(
    isIssueActiveInMonth(
      { ...baseIssue, created_on: "2026-10-01T08:00:00Z", updated_on: "2026-12-02T08:00:00Z" },
      "2026-11-01",
      "2026-11-30"
    ),
    false
  );

  assert.equal(
    isIssueActiveInMonth(
      {
        ...baseIssue,
        created_on: "2026-10-01T08:00:00Z",
        updated_on: "2026-12-02T08:00:00Z",
        status_history: [{ at: "2026-11-15T09:00:00Z", by: "Tin", from: "In Progress", to: "Resolved" }],
      },
      "2026-11-01",
      "2026-11-30"
    ),
    true
  );
});

test("groupIssuesByProjectAndStory groups subtasks under parent story using Map lookup", () => {
  const parentStory: RedmineIssue = {
    id: 500,
    project: { id: 64, name: "Hệ thống Esign" },
    tracker: { id: 3, name: "User Stories" },
    status: { id: 2, name: "In Progress" },
    priority: { id: 1, name: "Normal" },
    subject: "#1. Story cha",
    description: "",
    start_date: "",
    due_date: "",
    done_ratio: 50,
    estimated_hours: 16,
  };
  const childTask: RedmineIssue = {
    ...parentStory,
    id: 501,
    tracker: { id: 5, name: "Features" },
    subject: "#1.1 [API] Subtask con",
    parent: { id: 500 },
  };
  const standalone: RedmineIssue = {
    ...parentStory,
    id: 600,
    project: { id: 1, name: "EIU-Ticket" },
    subject: "Fix bug độc lập",
  };

  const groups = groupIssuesByProjectAndStory([childTask, standalone], new Map([[500, parentStory]]));
  assert.equal(groups.length, 2);
  const esign = groups.find((g) => g.projectId === 64);
  assert.ok(esign);
  assert.equal(esign.stories[0].parentId, 500);
  assert.equal(esign.stories[0].parentSubject, "#1. Story cha");
  assert.equal(esign.stories[0].issues.length, 1);
});

test("MCP server exposes and executes get_monthly_tasks over JSON-RPC stdio (mock mode)", async () => {
  const serverPath = path.resolve(__dirname, "../build/index.js");
  const child = spawn("node", [serverPath], {
    env: {
      ...process.env,
      REDMINE_URL: "http://redmine.cua-ban.com",
      REDMINE_API_KEY: "your_api_key_here",
    },
  });

  const responses: any[] = [];
  let buf = "";
  child.stdout.on("data", (chunk) => {
    buf += chunk.toString();
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      if (line.trim()) responses.push(JSON.parse(line));
    }
  });

  const send = (id: number, method: string, params: any) => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  };

  send(1, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "unit-test", version: "1.0.0" },
  });
  send(2, "tools/list", {});
  send(3, "tools/call", {
    name: "get_monthly_tasks",
    arguments: { year: 2026, month: 11 },
  });

  const waitUntil = Date.now() + 5000;
  while (responses.length < 3 && Date.now() < waitUntil) {
    await new Promise((r) => setTimeout(r, 50));
  }
  child.kill();

  assert.equal(responses.length, 3);
  const toolsList = responses.find((r) => r.id === 2);
  assert.ok(toolsList.result.tools.some((t: any) => t.name === "get_monthly_tasks"));

  const callRes = responses.find((r) => r.id === 3);
  assert.ok(!callRes.result.isError);
  const payload = JSON.parse(callRes.result.content[0].text);
  assert.equal(payload.year, 2026);
  assert.equal(payload.month, 11);
  assert.equal(payload.workingDaysCount, 21);
  assert.equal(payload.calendar.length, 30);
  assert.ok(payload.projects.length > 0);
});
