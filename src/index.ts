import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { getProjects, getProjectIssues, getIssueDetails, createIssue, updateIssue, getMonthlyTasks, isMockMode } from "./redmine-client";

const server = new Server(
  {
    name: "redmine-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Register Tool List
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "list_projects",
        description: "List all projects in Redmine.",
        inputSchema: {
          type: "object",
          properties: {},
        },
      },
      {
        name: "list_project_issues",
        description: "List all issues/tasks for a given project. Useful to see parent tasks and overall list.",
        inputSchema: {
          type: "object",
          properties: {
            projectId: {
              type: "number",
              description: "The numeric ID of the project.",
            },
            statusId: {
              type: "string",
              description: "Status filter: '*' for all (default), 'open', 'closed', or specific status ID.",
            },
          },
          required: ["projectId"],
        },
      },
      {
        name: "get_issue_details",
        description: "Get detailed information about a specific issue/task, including its full description, child subtasks, created_on/closed_on, spent_hours, and status_history (every status change with timestamp, e.g. when it was moved to Done).",
        inputSchema: {
          type: "object",
          properties: {
            issueId: {
              type: "number",
              description: "The numeric ID of the issue/task.",
            },
          },
          required: ["issueId"],
        },
      },
      {
        name: "create_subtask",
        description: "Create a subtask (child issue) under a parent issue/task in Redmine.",
        inputSchema: {
          type: "object",
          properties: {
            projectId: {
              type: "number",
              description: "The numeric ID of the project.",
            },
            parentIssueId: {
              type: "number",
              description: "The numeric ID of the parent task (User Story or Epic).",
            },
            subject: {
              type: "string",
              description: "The subject/title of the subtask (e.g. '#1.1 [API] Tên subtask').",
            },
            layer: {
              type: "string",
              description: "Architectural layer/scope: 'API', 'SPA', 'API, SPA', 'DevOps', 'Docs' (optional).",
            },
            description: {
              type: "string",
              description: "The detailed description of what needs to be done in this subtask.",
            },
            dueDate: {
              type: "string",
              description: "Due date in YYYY-MM-DD format (optional).",
            },
            trackerId: {
              type: "number",
              description: "The numeric ID of the tracker. Use 1 for Task, 3 for User Stories, 5 for Features. (optional)",
            },
            fixedVersionId: {
              type: "number",
              description: "The numeric ID of the target version (Sprint). (optional)",
            },
            statusId: {
              type: "number",
              description: "The numeric ID of the status (e.g. 9 for Sprint Backlog). Default: 9. (optional)",
            },
            priorityId: {
              type: "number",
              description: "The numeric ID of the priority (e.g. 1 for Normal). Default: 1. (optional)",
            },
            startDate: {
              type: "string",
              description: "Start date in YYYY-MM-DD format. Default is today. (optional)",
            },
            estimatedHours: {
              type: "number",
              description: "Estimated hours. Default: 8. (optional)",
            },
          },
          required: ["projectId", "subject"],
        },
      },
      {
        name: "get_monthly_tasks",
        description: "Aggregate all Redmine issues/tasks assigned to a user across all projects for a given month/year, grouped by project and parent User Story, along with the working-day calendar for monthly work report generation.",
        inputSchema: {
          type: "object",
          properties: {
            year: {
              type: "number",
              description: "Target report year (e.g. 2026).",
            },
            month: {
              type: "number",
              description: "Target report month (1 to 12).",
            },
            assignedTo: {
              type: "string",
              description: "Redmine user ID or 'me' (default 'me', or 'all' for all assignees).",
            },
            includeDetails: {
              type: "boolean",
              description: "When true, fetches issue descriptions and status_history for deeper analysis (slower). Default: false.",
            },
          },
          required: ["year", "month"],
        },
      },
      {
        name: "update_task",
        description: "Update an existing task/issue on Redmine (status, notes/comment, done ratio, description, dates, etc.).",
        inputSchema: {
          type: "object",
          properties: {
            issueId: {
              type: "number",
              description: "The numeric ID of the issue/task to update.",
            },
            notes: {
              type: "string",
              description: "Comments or journal notes to add to the issue.",
            },
            statusId: {
              type: "number",
              description: "The numeric ID of the new status (e.g. 1=New/Todo, 2=In Progress, 3=Resolved, 5=Closed, 9=Sprint Backlog). (optional)",
            },
            doneRatio: {
              type: "number",
              description: "Percentage completed (0 - 100). (optional)",
            },
            subject: {
              type: "string",
              description: "Updated subject/title of the issue. (optional)",
            },
            description: {
              type: "string",
              description: "Updated detailed description. (optional)",
            },
            estimatedHours: {
              type: "number",
              description: "Updated estimated hours. (optional)",
            },
            assignedToId: {
              type: "number",
              description: "User ID to assign the issue to. (optional)",
            },
            priorityId: {
              type: "number",
              description: "Priority ID (1=Normal, 2=High, 3=Urgent). (optional)",
            },
            startDate: {
              type: "string",
              description: "Start date in YYYY-MM-DD format. (optional)",
            },
            dueDate: {
              type: "string",
              description: "Due date in YYYY-MM-DD format. (optional)",
            },
          },
          required: ["issueId"],
        },
      },
    ],
  };
});

// Handle Tool Call
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  try {
    const { name, arguments: args } = request.params;

    switch (name) {
      case "list_projects": {
        const projects = await getProjects();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(projects, null, 2),
            },
          ],
        };
      }

      case "list_project_issues": {
        if (!args || typeof args.projectId !== "number") {
          throw new McpError(ErrorCode.InvalidParams, "projectId must be a number");
        }
        const statusFilter = typeof args.statusId === "string" ? args.statusId : "*";
        const issues = await getProjectIssues(args.projectId, statusFilter);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(issues, null, 2),
            },
          ],
        };
      }

      case "get_issue_details": {
        if (!args || typeof args.issueId !== "number") {
          throw new McpError(ErrorCode.InvalidParams, "issueId must be a number");
        }
        const issue = await getIssueDetails(args.issueId);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(issue, null, 2),
            },
          ],
        };
      }

      case "create_subtask": {
        if (
          !args ||
          typeof args.projectId !== "number" ||
          typeof args.subject !== "string"
        ) {
          throw new McpError(ErrorCode.InvalidParams, "Invalid parameters for create_subtask");
        }

        const start = (args.startDate as string) || new Date().toLocaleDateString('en-CA');
        let due = args.dueDate as string | undefined;
        if (!due) {
          const startDateObj = new Date(start);
          startDateObj.setDate(startDateObj.getDate() + 7);
          due = startDateObj.toLocaleDateString('en-CA');
        }

        let finalSubject = args.subject as string;
        if (args.layer && typeof args.layer === "string" && !finalSubject.includes(`[${args.layer}]`)) {
          const match = finalSubject.match(/^(\s*#\d+(\.\d+)?\s*)(.*)$/);
          if (match) {
            finalSubject = `${match[1]}[${args.layer}] ${match[3]}`.trim();
          } else {
            finalSubject = `[${args.layer}] ${finalSubject}`.trim();
          }
        }

        const newIssue = await createIssue({
          project_id: args.projectId,
          subject: finalSubject,
          parent_issue_id: args.parentIssueId as number | undefined,
          description: args.description as string | undefined,
          due_date: due,
          tracker_id: (args.trackerId as number) || 5, // Default 5=Features for Subtask in EIU
          fixed_version_id: args.fixedVersionId as number | undefined,
          status_id: (args.statusId as number) || 9, // Default 9=Sprint Backlog
          priority_id: (args.priorityId as number) || 1, // Default to Normal
          start_date: start,
          estimated_hours: (args.estimatedHours as number) || 8, // Default to 8h
        });

        return {
          content: [
            {
              type: "text",
              text: `Subtask created successfully!\nID: #${newIssue.id}\nSubject: ${newIssue.subject}\nParent: #${args.parentIssueId}`,
            },
          ],
        };
      }

      case "get_monthly_tasks": {
        if (!args || typeof args.year !== "number" || typeof args.month !== "number") {
          throw new McpError(ErrorCode.InvalidParams, "year and month must be numbers");
        }
        const result = await getMonthlyTasks({
          year: args.year,
          month: args.month,
          assignedTo: typeof args.assignedTo === "string" ? args.assignedTo : "me",
          includeDetails: typeof args.includeDetails === "boolean" ? args.includeDetails : false,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      }

      case "update_task": {
        if (!args || typeof args.issueId !== "number") {
          throw new McpError(ErrorCode.InvalidParams, "issueId must be a number");
        }

        const result = await updateIssue(args.issueId, {
          notes: args.notes as string | undefined,
          status_id: args.statusId as number | undefined,
          done_ratio: args.doneRatio as number | undefined,
          subject: args.subject as string | undefined,
          description: args.description as string | undefined,
          estimated_hours: args.estimatedHours as number | undefined,
          assigned_to_id: args.assignedToId as number | undefined,
          priority_id: args.priorityId as number | undefined,
          start_date: args.startDate as string | undefined,
          due_date: args.dueDate as string | undefined,
        });

        return {
          content: [
            {
              type: "text",
              text: result.message,
            },
          ],
        };
      }

      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }
  } catch (error: any) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: error instanceof McpError ? error.message : String(error),
        },
      ],
    };
  }
});

// Run server using stdio transport
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Redmine MCP Server running on stdio");
  if (isMockMode()) {
    console.error("WARNING: Running in MOCK MODE because REDMINE_URL or REDMINE_API_KEY is not configured.");
  }
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
