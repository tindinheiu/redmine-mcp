#!/usr/bin/env node
"use strict";

/**
 * CLI hỗ trợ đọc và điền báo cáo công việc tháng lên EIU Portal thông qua Orca Browser (`orca`).
 * Không tự động đăng nhập và không tự động bấm "Gửi đi" để đảm bảo người dùng luôn kiểm soát bước xác nhận cuối.
 */

const { execFileSync } = require("child_process");
const fs = require("fs");

const PORTAL_CV_URL = "https://portal.eiu.edu.vn/modules/cv/cv.aspx?cv_action=0";

function resolveOrcaBin() {
  if (process.env.ORCA_CLI_COMMAND) return process.env.ORCA_CLI_COMMAND;
  if (process.env.ORCA_DEV_REPO_ROOT) return "orca-dev";
  return "orca";
}

function runOrca(args) {
  const orcaBin = resolveOrcaBin();
  const stdout = execFileSync(orcaBin, args, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  const parsed = JSON.parse(stdout);
  if (!parsed.ok) {
    throw new Error(`Orca command failed (${args[0]}): ${JSON.stringify(parsed)}`);
  }
  return parsed.result;
}

function evalPage(pageId, expression) {
  const res = runOrca(["eval", "--page", pageId, "--expression", expression, "--json"]);
  if (res.origin && res.origin.includes("security/login.aspx")) {
    throw new Error(
      "Phiên đăng nhập EIU Portal trên Orca Browser đã hết hạn (login.aspx). Vui lòng đăng nhập lại trên Orca Browser rồi thử lại."
    );
  }
  if (typeof res.result === "string") {
    try {
      return JSON.parse(res.result);
    } catch {
      return res.result;
    }
  }
  return res.result;
}

function findPortalTab(explicitPageId) {
  const res = runOrca(["tab", "list", "--json"]);
  const tabs = res.tabs || [];

  if (explicitPageId) {
    const found = tabs.find((t) => t.browserPageId === explicitPageId);
    if (!found) throw new Error(`Không tìm thấy Orca tab với browserPageId=${explicitPageId}`);
    return found;
  }

  const portalTab =
    tabs.find((t) => t.url && t.url.includes("portal.eiu.edu.vn/modules/cv/")) ||
    tabs.find((t) => t.url && t.url.includes("portal.eiu.edu.vn"));

  if (!portalTab) {
    throw new Error(
      "Không tìm thấy tab EIU Portal đang mở trong Orca Browser. Hãy mở https://portal.eiu.edu.vn/modules/cv/cv.aspx?cv_action=0 và đăng nhập trước."
    );
  }
  if (portalTab.url.includes("security/login.aspx")) {
    throw new Error(
      "Tab EIU Portal trên Orca Browser đang ở màn hình đăng nhập (login.aspx). Vui lòng đăng nhập trước."
    );
  }
  return portalTab;
}

function ensurePortalMonthYear(pageId, targetMonth, targetYear) {
  const state = evalPage(
    pageId,
    `({
      href: location.href,
      month: document.querySelector('#maincontrol_ctl00_ddrMonth')?.value || null,
      year: document.querySelector('#maincontrol_ctl00_ddrYear')?.value || null
    })`
  );

  if (!state.href.includes("/modules/cv/cv.aspx") || !state.month || !state.year) {
    runOrca(["goto", "--page", pageId, "--url", PORTAL_CV_URL, "--json"]);
  }

  const afterNav = evalPage(
    pageId,
    `({
      month: document.querySelector('#maincontrol_ctl00_ddrMonth')?.value || null,
      year: document.querySelector('#maincontrol_ctl00_ddrYear')?.value || null
    })`
  );

  if (!afterNav.month || !afterNav.year) {
    throw new Error("Không tìm thấy bảng chọn tháng/năm trên trang Portal (có thể chưa đăng nhập).");
  }

  if (Number(afterNav.month) !== targetMonth || Number(afterNav.year) !== targetYear) {
    runOrca([
      "select",
      "--page",
      pageId,
      "--selector",
      "#maincontrol_ctl00_ddrMonth",
      "--value",
      String(targetMonth),
      "--json",
    ]);
    runOrca([
      "select",
      "--page",
      pageId,
      "--selector",
      "#maincontrol_ctl00_ddrYear",
      "--value",
      String(targetYear),
      "--json",
    ]);
    runOrca([
      "click",
      "--page",
      pageId,
      "--selector",
      "#maincontrol_ctl00_btnView",
      "--json",
    ]);
  }

  // Xác minh bảng đã load đúng kỳ tháng/năm mục tiêu
  const verified = evalPage(
    pageId,
    `({
      month: document.querySelector('#maincontrol_ctl00_ddrMonth')?.value,
      year: document.querySelector('#maincontrol_ctl00_ddrYear')?.value,
      rowCount: document.querySelectorAll('textarea[id*=txtReportWork]').length
    })`
  );
  if (Number(verified.month) !== targetMonth || Number(verified.year) !== targetYear) {
    throw new Error(
      `Không thể chuyển sang kỳ ${targetMonth}/${targetYear} (hiện tại: ${verified.month}/${verified.year}).`
    );
  }
}

function readCurrentPortalEntries(pageId) {
  return evalPage(
    pageId,
    `({
      month: Number(document.querySelector('#maincontrol_ctl00_ddrMonth')?.value),
      year: Number(document.querySelector('#maincontrol_ctl00_ddrYear')?.value),
      entries: Array.from(document.querySelectorAll('textarea[id*=txtReportWork]')).map((ta, idx) => {
        const tr = ta.closest('tr');
        const dateStr = tr?.querySelector('td')?.innerText?.trim() || '';
        const dayMatch = dateStr.match(/^(\\d{1,2})\\//);
        const hours = Array.from(tr?.querySelectorAll('input[id*=txtHourWork]') || []).map(i => i.value);
        return {
          rowIndex: idx,
          day: dayMatch ? Number(dayMatch[1]) : idx + 1,
          dateStr,
          text: ta.value,
          lvhc: Number(hours[0] || 0),
          otWeek: Number(hours[1] || 0),
          otWeekend: Number(hours[2] || 0),
          otHoliday: Number(hours[3] || 0)
        };
      })
    })`
  );
}

function validatePlan(plan) {
  if (!plan || !Number.isInteger(plan.year) || !Number.isInteger(plan.month)) {
    throw new Error("File kế hoạch phải có 'year' và 'month' là số nguyên.");
  }
  if (plan.month < 1 || plan.month > 12) {
    throw new Error(`Tháng không hợp lệ: ${plan.month}`);
  }
  const daysInMonth = new Date(plan.year, plan.month, 0).getDate();
  if (!Array.isArray(plan.entries) || plan.entries.length === 0) {
    throw new Error("File kế hoạch phải có mảng 'entries' không rỗng.");
  }

  const seenDays = new Set();
  return plan.entries.map((e) => {
    if (!Number.isInteger(e.day) || e.day < 1 || e.day > daysInMonth) {
      throw new Error(`Ngày không hợp lệ: ${e.day} (tháng ${plan.month}/${plan.year} có ${daysInMonth} ngày).`);
    }
    if (seenDays.has(e.day)) {
      throw new Error(`Trùng lặp ngày ${e.day} trong kế hoạch.`);
    }
    seenDays.add(e.day);

    const toHour = (val, field) => {
      const n = val === undefined || val === null ? 0 : Number(val);
      if (!Number.isFinite(n) || n < 0 || n > 24) {
        throw new Error(`Giá trị giờ không hợp lệ (${field}=${val}) tại ngày ${e.day}.`);
      }
      return n.toFixed(2);
    };

    return {
      day: e.day,
      text: typeof e.text === "string" ? e.text : "",
      lvhc: toHour(e.lvhc, "lvhc"),
      otWeek: toHour(e.otWeek, "otWeek"),
      otWeekend: toHour(e.otWeekend, "otWeekend"),
      otHoliday: toHour(e.otHoliday, "otHoliday"),
    };
  });
}

function parseCliArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === "--dry-run") opts.dryRun = true;
    else if (token === "--save") opts.save = true;
    else if (token.startsWith("--")) {
      const key = token.slice(2);
      opts[key] = rest[++i];
    }
  }
  return { command, opts };
}

function main() {
  const { command, opts } = parseCliArgs(process.argv.slice(2));
  if (!command || command === "--help" || command === "-h") {
    console.log(
      [
        "Usage:",
        "  node scripts/portal-fill.js read --month <1-12> --year <YYYY> [--page <browserPageId>]",
        "  node scripts/portal-fill.js apply --file <plan.json> [--dry-run] [--save] [--page <browserPageId>]",
      ].join("\n")
    );
    process.exit(0);
  }

  const tab = findPortalTab(opts.page);
  const pageId = tab.browserPageId;

  if (command === "read") {
    const month = Number(opts.month);
    const year = Number(opts.year);
    if (!Number.isInteger(month) || !Number.isInteger(year)) {
      throw new Error("Lệnh 'read' cần --month và --year hợp lệ.");
    }
    ensurePortalMonthYear(pageId, month, year);
    const data = readCurrentPortalEntries(pageId);
    console.log(JSON.stringify(data, null, 2));
    return;
  }

  if (command === "apply") {
    if (!opts.file) throw new Error("Lệnh 'apply' cần --file <plan.json>.");
    const raw = fs.readFileSync(opts.file, "utf8");
    const plan = JSON.parse(raw);
    const normalizedEntries = validatePlan(plan);

    ensurePortalMonthYear(pageId, plan.month, plan.year);
    const current = readCurrentPortalEntries(pageId);
    const currentByDay = new Map(current.entries.map((e) => [e.day, e]));

    const diffs = normalizedEntries.map((entry) => {
      const prev = currentByDay.get(entry.day);
      const changed =
        !prev ||
        prev.text !== entry.text ||
        Number(prev.lvhc).toFixed(2) !== entry.lvhc ||
        Number(prev.otWeek).toFixed(2) !== entry.otWeek ||
        Number(prev.otWeekend).toFixed(2) !== entry.otWeekend ||
        Number(prev.otHoliday).toFixed(2) !== entry.otHoliday;
      return { day: entry.day, changed, next: entry };
    });

    const totalLvhc = normalizedEntries.reduce((sum, e) => sum + Number(e.lvhc), 0);
    const changedCount = diffs.filter((d) => d.changed).length;

    if (opts.dryRun) {
      console.log(
        JSON.stringify(
          {
            dryRun: true,
            pageId,
            period: `${plan.month}/${plan.year}`,
            totalDaysInPlan: normalizedEntries.length,
            changedDaysCount: changedCount,
            totalLvhcHours: totalLvhc,
            changedDays: diffs.filter((d) => d.changed).map((d) => d.day),
          },
          null,
          2
        )
      );
      return;
    }

    // Điền toàn bộ các dòng vào DOM trong 1 lần eval (truyền JSON thuần, an toàn)
    const payloadJson = JSON.stringify(normalizedEntries);
    const fillResult = evalPage(
      pageId,
      `(() => {
        const entries = ${payloadJson};
        const byDay = new Map(entries.map(e => [e.day, e]));
        let updated = 0;
        document.querySelectorAll('textarea[id*=txtReportWork]').forEach((ta, idx) => {
          const tr = ta.closest('tr');
          const dateStr = tr?.querySelector('td')?.innerText?.trim() || '';
          const dayMatch = dateStr.match(/^(\\d{1,2})\\//);
          const day = dayMatch ? Number(dayMatch[1]) : idx + 1;
          const item = byDay.get(day);
          if (!item) return;

          ta.value = item.text;
          ta.dispatchEvent(new Event('input', { bubbles: true }));
          ta.dispatchEvent(new Event('change', { bubbles: true }));

          const hrs = tr.querySelectorAll('input[id*=txtHourWork]');
          const vals = [item.lvhc, item.otWeek, item.otWeekend, item.otHoliday];
          vals.forEach((v, i) => {
            if (hrs[i]) {
              hrs[i].value = v;
              hrs[i].dispatchEvent(new Event('input', { bubbles: true }));
              hrs[i].dispatchEvent(new Event('change', { bubbles: true }));
            }
          });
          updated++;
        });
        return { updated };
      })()`
    );

    let saved = false;
    if (opts.save) {
      runOrca([
        "click",
        "--page",
        pageId,
        "--selector",
        "#maincontrol_ctl00_btnSave",
        "--json",
      ]);
      saved = true;
    }

    console.log(
      JSON.stringify(
        {
          applied: true,
          savedDraft: saved,
          submitted: false,
          pageId,
          period: `${plan.month}/${plan.year}`,
          rowsUpdated: fillResult.updated,
          totalLvhcHours: totalLvhc,
        },
        null,
        2
      )
    );
    return;
  }

  throw new Error(`Lệnh không hợp lệ: ${command}. Dùng 'read' hoặc 'apply'.`);
}

try {
  main();
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
