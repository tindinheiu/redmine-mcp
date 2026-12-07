export interface RedmineProject {
  id: number;
  name: string;
  identifier: string;
  description: string;
}

export interface RedmineIssue {
  id: number;
  project: { id: number; name: string };
  tracker: { id: number; name: string };
  status: { id: number; name: string };
  priority: { id: number; name: string };
  subject: string;
  description: string;
  start_date: string;
  due_date: string;
  done_ratio: number;
  estimated_hours: number | null;
  assigned_to?: { id: number; name: string };
  parent?: { id: number };
  fixed_version?: { id: number; name: string };
  children?: Array<{ id: number; tracker: { name: string }; subject: string; status: { name: string } }>;
  tags?: string[];
  // Mốc thời gian thật của issue (chỉ có ở Real Mode)
  created_on?: string;
  updated_on?: string;
  closed_on?: string | null;
  spent_hours?: number | null;
  // Lịch sử đổi trạng thái lấy từ journals (vd: kéo task sang Done)
  status_history?: StatusChange[];
}

export interface StatusChange {
  at: string;
  by: string;
  from: string | null;
  to: string;
}

export const MOCK_PROJECTS: RedmineProject[] = [
  {
    id: 1,
    name: "Hệ thống Lý lịch Khoa học",
    identifier: "he-thong-ly-lich-khoa-hoc",
    description: "Hệ thống quản lý lý lịch khoa học của giảng viên và nghiên cứu viên"
  }
];

export const MOCK_ISSUES: RedmineIssue[] = [
  {
    id: 4528,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 1, name: "User Stories" },
    status: { id: 2, name: "Sprint Backlog" },
    priority: { id: 2, name: "Normal" },
    subject: "#2. Kê khai các công trình nghiên cứu",
    description: "Đầu việc lớn quản lý phần kê khai công trình nghiên cứu của giảng viên.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 25,
    estimated_hours: 8,
    assigned_to: { id: 101, name: "Tin Đoàn Định" }
  },
  {
    id: 4529,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 3, name: "Testing" },
    priority: { id: 2, name: "Normal" },
    subject: "#2.1. Phát triển Form kê khai động theo từng danh mục",
    description: "Thiết kế và phát triển giao diện form cho phép người dùng kê khai thông tin động dựa trên các danh mục công trình khác nhau.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 80,
    estimated_hours: null,
    assigned_to: { id: 101, name: "Tin Đoàn Định" },
    parent: { id: 4528 }
  },
  {
    id: 4530,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#2.2. Kê khai dành cho đồng nghiên cứu, nhiều người cùng một bài",
    description: "- Một bài nghiên cứu/ báo cáo có thể có nhiều người đồng nghiên cứu (có thể là giảng viên hoặc là sinh viên)\n*) nếu là sinh viên thì cần có tên và trường của sinh viên đang học.\n\n- Chọn vai trò tác giả (Author Type) đóng góp của thành viên:\n+ \"First author\" (Tác giả chính phụ trách thực hiện và viết bản thảo)\n+ \"Co-author\" (Đồng tác giả tham gia hỗ trợ nghiên cứu)\n+ \"Corresponding author\" (Tác giả liên hệ chịu trách nhiệm xử lý làm việc với tạp chí).",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4528 },
    tags: ["API", "SPA"]
  },
  {
    id: 4531,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#2.3. Xuất file học thuật",
    description: "Hỗ trợ xuất thông tin công trình nghiên cứu ra các file báo cáo học thuật.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4528 }
  },
  {
    id: 4532,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 1, name: "User Stories" },
    status: { id: 2, name: "Sprint Backlog" },
    priority: { id: 2, name: "Normal" },
    subject: "#3. Phát triển hệ thống quản lý dành cho P.NCKH",
    description: "Xây dựng các chức năng quản lý, phê duyệt của Phòng Nghiên cứu Khoa học.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null
  },
  {
    id: 4533,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#3.1. Phát triển chức năng Duyệt / Từ chối / Yêu cầu chỉnh sửa",
    description: "Giao diện và API xử lý trạng thái duyệt, từ chối, hoặc gửi trả yêu cầu sửa đổi công trình khoa học.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4532 }
  },
  {
    id: 4534,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#3.2. Phát triển Danh sách các bài báo, có bộ lọc filter",
    description: "Trang hiển thị toàn bộ bài báo nghiên cứu khoa học kèm theo bộ lọc thông minh.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4532 }
  },
  {
    id: 4535,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#3.3. Tích hợp hệ thống gửi Email thông báo cho Giảng viên",
    description: "Hệ thống tự động gửi email thông báo trạng thái phê duyệt cho giảng viên.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4532 }
  },
  {
    id: 4536,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#3.4. Xuất file PDF - Excel",
    description: "Chức năng xuất danh sách hoặc thông tin chi tiết các bài báo ra file PDF và Excel phục vụ báo cáo.",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4532 }
  },
  {
    id: 4537,
    project: { id: 1, name: "Hệ thống Lý lịch Khoa học" },
    tracker: { id: 2, name: "Features" },
    status: { id: 1, name: "Todo" },
    priority: { id: 2, name: "Normal" },
    subject: "#3.5. Phát triển trang quản lý Dashboard",
    description: "Trang thống kê số liệu nghiên cứu khoa học trực quan (Dashboard).",
    start_date: "2026-06-23",
    due_date: "2026-06-30",
    done_ratio: 0,
    estimated_hours: null,
    parent: { id: 4532 }
  }
];
