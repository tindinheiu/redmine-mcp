import { RedmineIssue } from "./mock-data";

export interface MonthDayInfo {
  day: number;
  dateStr: string; // D/M/YYYY khớp định dạng hiển thị trên EIU Portal
  isoDate: string; // YYYY-MM-DD
  dayOfWeek: number; // 0=CN .. 6=T7
  dayName: string;
  isWeekend: boolean;
}

export interface MonthlyStoryGroup {
  parentId: number | null;
  parentSubject: string | null;
  parentTracker: string | null;
  issues: RedmineIssue[];
}

export interface MonthlyProjectGroup {
  projectId: number;
  projectName: string;
  issueCount: number;
  stories: MonthlyStoryGroup[];
}

const VI_DAY_NAMES = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;

/**
 * Tạo lịch đầy đủ các ngày trong tháng và đếm số ngày làm việc (T2-T6).
 * Độ phức tạp: O(D) với D = số ngày trong tháng (28..31).
 */
export function buildMonthCalendar(year: number, month: number): {
  days: MonthDayInfo[];
  workingDaysCount: number;
  monthStartIso: string;
  monthEndIso: string;
} {
  const daysInMonth = new Date(year, month, 0).getDate();
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const days: MonthDayInfo[] = [];
  let workingDaysCount = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, month - 1, d).getDay();
    const isWeekend = dow === 0 || dow === 6;
    if (!isWeekend) workingDaysCount++;

    days.push({
      day: d,
      dateStr: `${d}/${month}/${year}`,
      isoDate: `${year}-${pad2(month)}-${pad2(d)}`,
      dayOfWeek: dow,
      dayName: VI_DAY_NAMES[dow],
      isWeekend,
    });
  }

  return {
    days,
    workingDaysCount,
    monthStartIso: `${year}-${pad2(month)}-01`,
    monthEndIso: `${year}-${pad2(month)}-${pad2(daysInMonth)}`,
  };
}

/**
 * Chuẩn hóa chuỗi ngày/timestamp ISO về YYYY-MM-DD theo giờ local (+07:00) hoặc tiền tố ISO.
 */
function toIsoDatePrefix(value?: string | null): string | null {
  if (!value) return null;
  // Nếu là ngày thuần YYYY-MM-DD thì giữ nguyên, tránh lệch múi giờ khi parse UTC
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value.length >= 10 ? value.slice(0, 10) : null;
  }
  return parsed.toLocaleDateString("en-CA");
}

function isInMonthRange(dateValue: string | null | undefined, startIso: string, endIso: string): boolean {
  const iso = toIsoDatePrefix(dateValue);
  return iso !== null && iso >= startIso && iso <= endIso;
}

/**
 * Kiểm tra issue có phát sinh hoạt động trong tháng báo cáo hay không
 * (tạo mới, đóng, cập nhật, khoảng start/due, hoặc lịch sử đổi trạng thái).
 * Độ phức tạp: O(H) với H là số lần đổi trạng thái của issue.
 */
export function isIssueActiveInMonth(
  issue: RedmineIssue & { updated_on?: string },
  monthStartIso: string,
  monthEndIso: string
): boolean {
  if (
    isInMonthRange(issue.created_on, monthStartIso, monthEndIso) ||
    isInMonthRange(issue.closed_on, monthStartIso, monthEndIso) ||
    isInMonthRange(issue.updated_on, monthStartIso, monthEndIso)
  ) {
    return true;
  }

  if (issue.status_history?.some((h) => isInMonthRange(h.at, monthStartIso, monthEndIso))) {
    return true;
  }

  // Trường hợp issue chỉ có start_date/due_date nằm giao với tháng (ví dụ mock data)
  if (!issue.created_on && !issue.updated_on) {
    if (isInMonthRange(issue.start_date, monthStartIso, monthEndIso)) return true;
    if (isInMonthRange(issue.due_date, monthStartIso, monthEndIso)) return true;
  }

  return false;
}

/**
 * Gom nhóm issues theo Project -> Parent Story (hoặc nhóm Độc lập) với Map O(N).
 */
export function groupIssuesByProjectAndStory(
  issues: RedmineIssue[],
  parentLookup: Map<number, RedmineIssue>
): MonthlyProjectGroup[] {
  // Map giữ toàn bộ issues có sẵn để tra cứu parent nhanh O(1)
  const issueById = new Map<number, RedmineIssue>(parentLookup);
  for (const issue of issues) {
    issueById.set(issue.id, issue);
  }

  const projectMap = new Map<
    number,
    {
      projectName: string;
      issueCount: number;
      stories: Map<number | "standalone", MonthlyStoryGroup>;
    }
  >();

  for (const issue of issues) {
    let projectEntry = projectMap.get(issue.project.id);
    if (!projectEntry) {
      projectEntry = {
        projectName: issue.project.name,
        issueCount: 0,
        stories: new Map(),
      };
      projectMap.set(issue.project.id, projectEntry);
    }
    projectEntry.issueCount++;

    const parentId = issue.parent?.id ?? null;
    const storyKey = parentId ?? "standalone";
    let storyGroup = projectEntry.stories.get(storyKey);

    if (!storyGroup) {
      const parentIssue = parentId ? issueById.get(parentId) : undefined;
      storyGroup = {
        parentId,
        parentSubject: parentIssue?.subject ?? (parentId ? `#${parentId}` : null),
        parentTracker: parentIssue?.tracker?.name ?? null,
        issues: [],
      };
      projectEntry.stories.set(storyKey, storyGroup);
    }

    storyGroup.issues.push(issue);
  }

  return Array.from(projectMap.entries())
    .map(([projectId, data]) => ({
      projectId,
      projectName: data.projectName,
      issueCount: data.issueCount,
      stories: Array.from(data.stories.values()).sort((a, b) => (a.parentId ?? 0) - (b.parentId ?? 0)),
    }))
    .sort((a, b) => b.issueCount - a.issueCount);
}
